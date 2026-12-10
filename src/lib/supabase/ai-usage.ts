import { createAuthClient } from './client'

/** Per-user free-tier quota for the server-side Gemini fallback (per calendar month). */
export const FREE_TIER_MONTHLY_QUOTA = 30

export interface AiUsage {
  yearMonth: string
  requestCount: number
  remaining: number
}

/**
 * Stable year-month key for the supplied date. Uses UTC so the boundary is
 * unambiguous regardless of the user's local timezone (the cost ceiling
 * cares about Google's billing calendar, not the user's wall clock).
 */
export function currentYearMonth(now: Date = new Date()): string {
  const year = now.getUTCFullYear()
  const month = String(now.getUTCMonth() + 1).padStart(2, '0')
  return `${year}-${month}`
}

/**
 * Fetch the current month's request count for a user. Returns 0 when no row
 * exists yet (the user hasn't made any requests this month).
 */
export async function getCurrentUsage(
  token: string,
  userId: string,
  now: Date = new Date(),
): Promise<AiUsage> {
  const yearMonth = currentYearMonth(now)
  const client = createAuthClient(token)
  const { data, error } = await client
    .from('ai_usage')
    .select('request_count')
    .eq('user_id', userId)
    .eq('year_month', yearMonth)
    .maybeSingle()

  if (error) throw new Error(error.message)
  const requestCount = data?.request_count ?? 0
  return {
    yearMonth,
    requestCount,
    remaining: Math.max(0, FREE_TIER_MONTHLY_QUOTA - requestCount),
  }
}

/**
 * PostgREST's "function not found in the schema cache" code. Seen when
 * sql/005-ai-usage-atomic-increment.sql has not been applied to the project
 * yet, which is the one case where the legacy path below is still valid.
 */
const RPC_NOT_FOUND = 'PGRST202'

/**
 * Atomically add one to the caller's counter for the current month and return
 * the new count. The user and the month are derived inside the database from
 * the JWT and the server clock (see sql/005), so nothing here is
 * client-controllable beyond "spend one of my own requests".
 *
 * Returns `null` when the database function does not exist yet, so callers
 * can fall back to the legacy check-then-upsert path. Any other failure
 * throws: once the function is deployed the legacy write path is closed, and
 * silently falling back would let requests through uncounted.
 */
export async function consumeUsage(token: string): Promise<number | null> {
  const client = createAuthClient(token)
  const { data, error } = await client.rpc('increment_ai_usage')

  if (error) {
    if (error.code === RPC_NOT_FOUND) return null
    throw new Error(error.message)
  }
  if (typeof data !== 'number' || !Number.isFinite(data)) {
    throw new Error('increment_ai_usage returned an unexpected value')
  }
  return data
}

/** Shape a raw counter value the same way `getCurrentUsage` does. */
export function usageFromCount(requestCount: number, now: Date = new Date()): AiUsage {
  return {
    yearMonth: currentYearMonth(now),
    requestCount,
    remaining: Math.max(0, FREE_TIER_MONTHLY_QUOTA - requestCount),
  }
}

/**
 * LEGACY increment, used only while `increment_ai_usage()` is not deployed
 * (see `consumeUsage`). Read-then-upsert through the user's own JWT: it is
 * racy and depends on RLS policies that sql/005 drops. Remove it once sql/005
 * is applied everywhere.
 */
export async function incrementUsage(
  token: string,
  userId: string,
  now: Date = new Date(),
): Promise<number> {
  const yearMonth = currentYearMonth(now)
  const client = createAuthClient(token)

  const { data: existing, error: readError } = await client
    .from('ai_usage')
    .select('request_count')
    .eq('user_id', userId)
    .eq('year_month', yearMonth)
    .maybeSingle()

  if (readError) throw new Error(readError.message)

  const newCount = (existing?.request_count ?? 0) + 1
  const { error: writeError } = await client
    .from('ai_usage')
    .upsert(
      {
        user_id: userId,
        year_month: yearMonth,
        request_count: newCount,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,year_month' },
    )

  if (writeError) throw new Error(writeError.message)
  return newCount
}

export type FreeTierReservation =
  | { allowed: true; legacy: boolean }
  | { allowed: false; usage: AiUsage }

/**
 * Spend one free-tier request for the signed-in user BEFORE the model is
 * called, or report that the monthly quota is used up.
 *
 * Normal path: one atomic database call, so parallel requests cannot all
 * squeeze through at the limit and a failed model call still counts (it cost
 * a rate-limit slot on the provider side either way).
 *
 * Legacy path (`legacy: true`, only while sql/005 is not applied): the old
 * read-only check. The caller must then call `incrementUsage` after a
 * successful response, as before.
 *
 * Throws when the quota cannot be determined; callers answer 500 rather than
 * calling the model unmetered.
 */
export async function reserveFreeTierRequest(
  token: string,
  userId: string,
): Promise<FreeTierReservation> {
  const newCount = await consumeUsage(token)
  if (newCount === null) {
    const usage = await getCurrentUsage(token, userId)
    return usage.remaining <= 0 ? { allowed: false, usage } : { allowed: true, legacy: true }
  }
  if (newCount > FREE_TIER_MONTHLY_QUOTA) {
    return { allowed: false, usage: usageFromCount(newCount) }
  }
  return { allowed: true, legacy: false }
}
