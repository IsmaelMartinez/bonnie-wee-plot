/**
 * Dependency pings behind GET /api/health, with a short in-process cache.
 * Lives outside the route file because Next.js only allows route handlers
 * and config to be exported from `route.ts`.
 */

export type DependencyStatus = 'ok' | 'unavailable'

const PING_TIMEOUT_MS = 3000

/**
 * Ping Upstash Redis to keep the free tier alive (evicts after 30 days of
 * inactivity). Non-critical: failure is reported, never thrown.
 */
async function pingRedis(): Promise<DependencyStatus> {
  const url = process.env.UPSTASH_REDIS_REST_URL
  const token = process.env.UPSTASH_REDIS_REST_TOKEN
  if (!url || !token) return 'unavailable'
  try {
    const res = await fetch(`${url}/ping`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(PING_TIMEOUT_MS),
    })
    return res.ok ? 'ok' : 'unavailable'
  } catch {
    return 'unavailable'
  }
}

/**
 * Run a trivial PostgREST query against Supabase to keep the free-tier
 * project from being paused (paused after ~7 days of inactivity, at which
 * point its hostname stops resolving and cloud sync + the Aitor free-tier
 * quota check both fail). Uses the anon key, so RLS returns no rows — the
 * query still reaches Postgres, which is what counts as activity.
 * Non-critical: failure is reported, never thrown.
 */
async function pingSupabase(): Promise<DependencyStatus> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !anonKey) return 'unavailable'
  try {
    const res = await fetch(`${url}/rest/v1/allotments?select=user_id&limit=1`, {
      headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` },
      signal: AbortSignal.timeout(PING_TIMEOUT_MS),
    })
    return res.ok ? 'ok' : 'unavailable'
  } catch {
    return 'unavailable'
  }
}

export interface DependencyReport {
  redis: DependencyStatus
  supabase: DependencyStatus
}

// The endpoint is public and unthrottled, and each uncached call costs one
// Redis command and one Postgres query. Without a cache anyone can spend the
// free-tier budgets of both (and so knock out the rate limiter) by looping on
// it. An all-ok result is reused for a minute; a result with a failure in it
// only briefly, so the keep-alive workflow's retries (20s apart) still reach
// the dependency again and a cold-start timeout is not reported for a minute.
// Per serverless instance, which is enough: an instance under load is warm.
const OK_CACHE_MS = 60_000
const FAILURE_CACHE_MS = 10_000

let cached: { report: DependencyReport; expiresAt: number } | null = null
let inFlight: Promise<DependencyReport> | null = null

export async function checkDependencies(): Promise<DependencyReport> {
  const now = Date.now()
  if (cached && cached.expiresAt > now) return cached.report
  // Concurrent callers share one round of pings.
  if (!inFlight) {
    inFlight = Promise.all([pingRedis(), pingSupabase()])
      .then(([redis, supabase]) => {
        const report: DependencyReport = { redis, supabase }
        const allOk = redis === 'ok' && supabase === 'ok'
        cached = {
          report,
          expiresAt: Date.now() + (allOk ? OK_CACHE_MS : FAILURE_CACHE_MS),
        }
        return report
      })
      .finally(() => {
        inFlight = null
      })
  }
  return inFlight
}

/** Test hook: forget the cached dependency report. */
export function resetHealthCache(): void {
  cached = null
  inFlight = null
}
