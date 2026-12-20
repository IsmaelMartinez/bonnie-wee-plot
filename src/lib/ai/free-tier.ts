import { NextResponse } from 'next/server'
import { callGemini, type GeminiCallOptions, type GeminiCallResult } from '@/lib/ai/gemini'
import {
  FREE_TIER_MONTHLY_QUOTA,
  incrementUsage,
  reserveFreeTierRequest,
  type FreeTierReservation,
} from '@/lib/supabase/ai-usage'
import { logger } from '@/lib/logger'

/** User-facing text that differs between the routes sharing the free tier. */
export interface FreeTierCopy {
  /** Appended to the missing-JWT-template error: how to bypass the free tier */
  bypassHint: string
  /** Quota-exhausted message; receives the monthly quota */
  quotaExceeded: (quota: number) => string
  /** Gemini answered 429 */
  busy: string
  /** Any other Gemini failure */
  failed: string
  /** Prefix for server log lines, e.g. "AI" or "Narration" */
  logLabel: string
}

export type FreeTierOutcome =
  | { ok: true; result: GeminiCallResult }
  | { ok: false; response: NextResponse }

/**
 * Run one request on the server-side Gemini free tier, shared by Aitor and
 * season narration: fetch the Supabase token, reserve the request against
 * the per-user monthly quota (atomic in the database, so parallel requests
 * cannot all pass at the limit), call Gemini, and on a pre-sql/005 database
 * count the request after a successful answer. Every failure comes back as
 * a ready-made response with fixed client text; provider detail stays in
 * the server log.
 */
export async function runFreeTierGemini(
  user: { userId: string; getToken: (options: { template: string }) => Promise<string | null> },
  call: Omit<GeminiCallOptions, 'apiKey'>,
  copy: FreeTierCopy,
): Promise<FreeTierOutcome> {
  const fail = (body: Record<string, unknown>, status: number): FreeTierOutcome => ({
    ok: false,
    response: NextResponse.json(body, { status }),
  })

  const supabaseToken = await user.getToken({ template: 'supabase' })
  if (!supabaseToken) {
    return fail({ error: `Free tier requires the "supabase" Clerk JWT template. ${copy.bypassHint}` }, 500)
  }

  let reservation: FreeTierReservation
  try {
    reservation = await reserveFreeTierRequest(supabaseToken, user.userId)
  } catch (err) {
    logger.error(`${copy.logLabel} quota check failed`, { error: String(err) })
    return fail({ error: 'Could not check your free-tier quota. Try again in a moment.' }, 500)
  }
  if (!reservation.allowed) {
    return fail(
      { error: copy.quotaExceeded(FREE_TIER_MONTHLY_QUOTA), quotaExceeded: true, usage: reservation.usage },
      429,
    )
  }

  let result: GeminiCallResult
  try {
    result = await callGemini({ ...call, apiKey: process.env.GEMINI_API_KEY ?? '' })
  } catch (err) {
    // The provider's own message can name the model, project or quota
    // bucket: keep it in the server log and give the client a fixed one.
    const status = (err as { status?: number }).status
    logger.error(`${copy.logLabel} Gemini call failed`, { error: String(err), status })
    return fail({ error: status === 429 ? copy.busy : copy.failed }, status === 429 ? 429 : 502)
  }

  if (reservation.legacy) {
    // Pre-sql/005 database: count after a successful response, as before.
    // A failure here must not cost the user an answer they already have.
    try {
      await incrementUsage(supabaseToken, user.userId)
    } catch (err) {
      logger.error(`${copy.logLabel} quota increment failed`, { error: String(err) })
    }
  }
  return { ok: true, result }
}
