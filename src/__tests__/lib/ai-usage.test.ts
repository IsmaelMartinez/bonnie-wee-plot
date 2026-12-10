import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  consumeUsage,
  currentYearMonth,
  FREE_TIER_MONTHLY_QUOTA,
  getCurrentUsage,
  incrementUsage,
  reserveFreeTierRequest,
} from '@/lib/supabase/ai-usage'

const mockMaybeSingle = vi.fn()
const mockUpsert = vi.fn()
const mockRpc = vi.fn()

vi.mock('@/lib/supabase/client', () => ({
  createAuthClient: () => ({
    rpc: mockRpc,
    from: () => ({
      select: () => ({
        eq: () => ({
          eq: () => ({
            maybeSingle: mockMaybeSingle,
          }),
        }),
      }),
      upsert: mockUpsert,
    }),
  }),
}))

describe('currentYearMonth', () => {
  it('formats a date as YYYY-MM in UTC', () => {
    expect(currentYearMonth(new Date('2026-05-09T22:00:00Z'))).toBe('2026-05-09'.slice(0, 7))
  })

  it('zero-pads single-digit months', () => {
    expect(currentYearMonth(new Date('2026-03-15T00:00:00Z'))).toBe('2026-03')
  })

  it('uses UTC, not local time', () => {
    // 23:30 UTC on the 31st of January is still January in UTC even if the
    // user's local time has rolled over to February.
    expect(currentYearMonth(new Date('2026-01-31T23:30:00Z'))).toBe('2026-01')
  })
})

describe('getCurrentUsage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns 0 used / quota remaining when no row exists', async () => {
    mockMaybeSingle.mockResolvedValueOnce({ data: null, error: null })
    const usage = await getCurrentUsage('token', 'user-123', new Date('2026-05-09T00:00:00Z'))
    expect(usage).toEqual({
      yearMonth: '2026-05',
      requestCount: 0,
      remaining: FREE_TIER_MONTHLY_QUOTA,
    })
  })

  it('returns the row count and computes remaining', async () => {
    mockMaybeSingle.mockResolvedValueOnce({ data: { request_count: 12 }, error: null })
    const usage = await getCurrentUsage('token', 'user-123', new Date('2026-05-09T00:00:00Z'))
    expect(usage.requestCount).toBe(12)
    expect(usage.remaining).toBe(FREE_TIER_MONTHLY_QUOTA - 12)
  })

  it('clamps remaining at 0 when usage exceeds quota', async () => {
    mockMaybeSingle.mockResolvedValueOnce({
      data: { request_count: FREE_TIER_MONTHLY_QUOTA + 5 },
      error: null,
    })
    const usage = await getCurrentUsage('token', 'user-123', new Date('2026-05-09T00:00:00Z'))
    expect(usage.remaining).toBe(0)
  })

  it('throws when the read fails', async () => {
    mockMaybeSingle.mockResolvedValueOnce({ data: null, error: { message: 'boom' } })
    await expect(getCurrentUsage('token', 'user-123')).rejects.toThrow('boom')
  })
})

describe('incrementUsage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockUpsert.mockResolvedValue({ error: null })
  })

  it('starts at 1 when no prior row', async () => {
    mockMaybeSingle.mockResolvedValueOnce({ data: null, error: null })
    const newCount = await incrementUsage('token', 'user-123', new Date('2026-05-09T00:00:00Z'))
    expect(newCount).toBe(1)
    expect(mockUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: 'user-123',
        year_month: '2026-05',
        request_count: 1,
      }),
      { onConflict: 'user_id,year_month' },
    )
  })

  it('increments the existing count', async () => {
    mockMaybeSingle.mockResolvedValueOnce({ data: { request_count: 7 }, error: null })
    const newCount = await incrementUsage('token', 'user-123', new Date('2026-05-09T00:00:00Z'))
    expect(newCount).toBe(8)
    expect(mockUpsert).toHaveBeenCalledWith(
      expect.objectContaining({ request_count: 8 }),
      expect.anything(),
    )
  })
})

describe('consumeUsage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('calls the argument-less database function and returns the new count', async () => {
    mockRpc.mockResolvedValueOnce({ data: 8, error: null })

    expect(await consumeUsage('token')).toBe(8)
    // No user id, month or count is sent: the database derives them from the
    // JWT and its own clock, so the client cannot steer the counter.
    expect(mockRpc).toHaveBeenCalledWith('increment_ai_usage')
    expect(mockUpsert).not.toHaveBeenCalled()
  })

  it('returns null when the function is not deployed yet (PGRST202)', async () => {
    mockRpc.mockResolvedValueOnce({
      data: null,
      error: { code: 'PGRST202', message: 'Could not find the function public.increment_ai_usage' },
    })

    expect(await consumeUsage('token')).toBeNull()
  })

  it('throws on any other failure rather than falling back', async () => {
    mockRpc.mockResolvedValueOnce({ data: null, error: { code: '42501', message: 'permission denied' } })

    await expect(consumeUsage('token')).rejects.toThrow('permission denied')
  })

  it('throws when the function returns something that is not a count', async () => {
    mockRpc.mockResolvedValueOnce({ data: null, error: null })

    await expect(consumeUsage('token')).rejects.toThrow(/unexpected value/)
  })
})

describe('reserveFreeTierRequest', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('with the atomic function deployed', () => {
    it('allows a request that lands on the quota exactly', async () => {
      mockRpc.mockResolvedValueOnce({ data: FREE_TIER_MONTHLY_QUOTA, error: null })

      expect(await reserveFreeTierRequest('token', 'user-123')).toEqual({ allowed: true, legacy: false })
      // No separate read: one round trip decides it.
      expect(mockMaybeSingle).not.toHaveBeenCalled()
    })

    it('denies the request that goes one over, reporting zero remaining', async () => {
      mockRpc.mockResolvedValueOnce({ data: FREE_TIER_MONTHLY_QUOTA + 1, error: null })

      const result = await reserveFreeTierRequest('token', 'user-123')

      expect(result.allowed).toBe(false)
      if (!result.allowed) {
        expect(result.usage.requestCount).toBe(FREE_TIER_MONTHLY_QUOTA + 1)
        expect(result.usage.remaining).toBe(0)
      }
    })

    it('lets only as many parallel requests through as the quota has left', async () => {
      // The database hands out consecutive counts; two slots are left.
      let count = FREE_TIER_MONTHLY_QUOTA - 2
      mockRpc.mockImplementation(async () => ({ data: ++count, error: null }))

      const results = await Promise.all(
        Array.from({ length: 6 }, () => reserveFreeTierRequest('token', 'user-123'))
      )

      expect(results.filter((r) => r.allowed)).toHaveLength(2)
    })

    it('propagates a database failure so the route can refuse the request', async () => {
      mockRpc.mockResolvedValueOnce({ data: null, error: { code: '57014', message: 'timeout' } })

      await expect(reserveFreeTierRequest('token', 'user-123')).rejects.toThrow('timeout')
      expect(mockMaybeSingle).not.toHaveBeenCalled()
    })
  })

  describe('before sql/005 is applied (function missing)', () => {
    const missing = { data: null, error: { code: 'PGRST202', message: 'not found' } }

    it('falls back to the read-only check and flags the legacy path', async () => {
      mockRpc.mockResolvedValueOnce(missing)
      mockMaybeSingle.mockResolvedValueOnce({ data: { request_count: 3 }, error: null })

      expect(await reserveFreeTierRequest('token', 'user-123')).toEqual({ allowed: true, legacy: true })
      // The fallback check itself writes nothing; the route increments later.
      expect(mockUpsert).not.toHaveBeenCalled()
    })

    it('denies on the fallback path once the quota is used up', async () => {
      mockRpc.mockResolvedValueOnce(missing)
      mockMaybeSingle.mockResolvedValueOnce({
        data: { request_count: FREE_TIER_MONTHLY_QUOTA },
        error: null,
      })

      const result = await reserveFreeTierRequest('token', 'user-123')

      expect(result.allowed).toBe(false)
      if (!result.allowed) expect(result.usage.remaining).toBe(0)
    })
  })
})
