/**
 * Aitor route, server-key (Gemini free tier) path: quota reservation, the
 * fail-closed rate limit, and what a provider failure may tell the client.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mockGetToken = vi.fn<(opts?: { template?: string }) => Promise<string | null>>(
  async () => 'supabase-token'
)
vi.mock('@clerk/nextjs/server', () => ({
  auth: async () => ({ userId: 'user_test_123', getToken: mockGetToken }),
}))

vi.mock('@/lib/ai/gemini', () => ({
  callGemini: vi.fn(),
}))

vi.mock('@/lib/supabase/ai-usage', () => ({
  FREE_TIER_MONTHLY_QUOTA: 30,
  reserveFreeTierRequest: vi.fn(),
  incrementUsage: vi.fn(),
}))

vi.mock('@/lib/server-rate-limiter', () => ({
  checkRateLimit: vi.fn(),
}))

const { POST } = await import('@/app/api/ai-advisor/route')
const { callGemini } = await import('@/lib/ai/gemini')
const { reserveFreeTierRequest, incrementUsage } = await import('@/lib/supabase/ai-usage')
const { checkRateLimit } = await import('@/lib/server-rate-limiter')

const callGeminiMock = vi.mocked(callGemini)
const reserveMock = vi.mocked(reserveFreeTierRequest)
const incrementUsageMock = vi.mocked(incrementUsage)
const checkRateLimitMock = vi.mocked(checkRateLimit)

const mockFetch = vi.fn()
global.fetch = mockFetch

function createRequest(headers: Record<string, string> = {}): NextRequest {
  return new NextRequest('http://localhost:3000/api/ai-advisor', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify({ message: 'When should I sow peas?' }),
  })
}

describe('AI Advisor API - free tier', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubEnv('GEMINI_API_KEY', 'gemini-test-key')
    vi.stubEnv('OPENAI_API_KEY', '')
    mockGetToken.mockResolvedValue('supabase-token')
    checkRateLimitMock.mockResolvedValue({ allowed: true, remaining: 19, resetInSeconds: 0 })
    reserveMock.mockResolvedValue({ allowed: true, legacy: false })
    callGeminiMock.mockResolvedValue({ text: 'Mid-March under cover.' })
  })

  describe('quota', () => {
    it('spends the request in the database before calling the model', async () => {
      const response = await POST(createRequest())
      const data = await response.json()

      expect(response.status).toBe(200)
      expect(data.response).toBe('Mid-March under cover.')
      expect(reserveMock).toHaveBeenCalledWith('supabase-token', 'user_test_123')
      expect(reserveMock.mock.invocationCallOrder[0]).toBeLessThan(
        callGeminiMock.mock.invocationCallOrder[0]
      )
      // Already counted atomically: no second, client-style write.
      expect(incrementUsageMock).not.toHaveBeenCalled()
    })

    it('answers 429 with the usage and never calls the model once the quota is spent', async () => {
      reserveMock.mockResolvedValueOnce({
        allowed: false,
        usage: { yearMonth: '2026-12', requestCount: 31, remaining: 0 },
      })

      const response = await POST(createRequest())
      const data = await response.json()

      expect(response.status).toBe(429)
      expect(data.quotaExceeded).toBe(true)
      expect(data.usage.remaining).toBe(0)
      expect(callGeminiMock).not.toHaveBeenCalled()
    })

    it('refuses with 500 rather than calling the model unmetered when the quota cannot be read', async () => {
      reserveMock.mockRejectedValueOnce(new Error('supabase down'))

      const response = await POST(createRequest())

      expect(response.status).toBe(500)
      expect(callGeminiMock).not.toHaveBeenCalled()
    })

    it('on a database without the atomic function, increments after a successful response', async () => {
      reserveMock.mockResolvedValueOnce({ allowed: true, legacy: true })

      const response = await POST(createRequest())

      expect(response.status).toBe(200)
      expect(incrementUsageMock).toHaveBeenCalledWith('supabase-token', 'user_test_123')
    })

    it('on that legacy path, a failed model call does not count', async () => {
      reserveMock.mockResolvedValueOnce({ allowed: true, legacy: true })
      callGeminiMock.mockRejectedValueOnce(new Error('boom'))

      await POST(createRequest())

      expect(incrementUsageMock).not.toHaveBeenCalled()
    })

    it('still returns the answer when the legacy increment fails', async () => {
      reserveMock.mockResolvedValueOnce({ allowed: true, legacy: true })
      incrementUsageMock.mockRejectedValueOnce(new Error('policy dropped'))

      const response = await POST(createRequest())
      const data = await response.json()

      expect(response.status).toBe(200)
      expect(data.response).toBe('Mid-March under cover.')
    })
  })

  describe('rate limiter outage', () => {
    it('asks the limiter to fail closed when opted in and the request spends a server key', async () => {
      vi.stubEnv('AI_RATE_LIMIT_FAIL_CLOSED', 'true')
      await POST(createRequest())
      vi.unstubAllEnvs()

      expect(checkRateLimitMock).toHaveBeenCalledWith(
        'user_test_123',
        expect.objectContaining({ failClosed: true })
      )
    })

    it('stays best-effort for a bring-your-own-key request, which bills the user', async () => {
      mockFetch.mockResolvedValueOnce(
        new Response(JSON.stringify({ choices: [{ message: { content: 'hi' } }] }), { status: 200 })
      )

      await POST(createRequest({ 'x-openai-token': 'sk-test-valid-key-12345678901234' }))

      expect(checkRateLimitMock).toHaveBeenCalledWith(
        'user_test_123',
        expect.objectContaining({ failClosed: false })
      )
      expect(reserveMock).not.toHaveBeenCalled()
    })

    it('answers 503 and touches neither the quota nor the model when the limiter is down', async () => {
      checkRateLimitMock.mockResolvedValueOnce({
        allowed: false,
        remaining: 0,
        resetInSeconds: 30,
        unavailable: true,
      })

      const response = await POST(createRequest())
      const data = await response.json()

      expect(response.status).toBe(503)
      expect(response.headers.get('Retry-After')).toBe('30')
      expect(data.error).toMatch(/temporarily unavailable/i)
      expect(reserveMock).not.toHaveBeenCalled()
      expect(callGeminiMock).not.toHaveBeenCalled()
    })

    it('keeps 429 for an ordinary limit hit', async () => {
      checkRateLimitMock.mockResolvedValueOnce({ allowed: false, remaining: 0, resetInSeconds: 120 })

      const response = await POST(createRequest())

      expect(response.status).toBe(429)
      expect(response.headers.get('Retry-After')).toBe('120')
    })
  })

  describe('provider errors', () => {
    it('gives the client fixed text, not the provider message', async () => {
      const err = new Error(
        'Quota exceeded for quota metric generate_content in project 123456789 for model gemini-x'
      ) as Error & { status?: number }
      err.status = 403
      callGeminiMock.mockRejectedValueOnce(err)

      const response = await POST(createRequest())
      const data = await response.json()

      expect(response.status).toBe(502)
      expect(data.error).toBe('Failed to get response from Aitor. Please try again.')
      expect(JSON.stringify(data)).not.toMatch(/123456789|gemini-x|quota metric/)
    })

    it('keeps 429 for a provider rate limit, without marking the user quota as exceeded', async () => {
      const err = new Error('RESOURCE_EXHAUSTED') as Error & { status?: number }
      err.status = 429
      callGeminiMock.mockRejectedValueOnce(err)

      const response = await POST(createRequest())
      const data = await response.json()

      expect(response.status).toBe(429)
      expect(data.error).toMatch(/busy/i)
      expect(data.quotaExceeded).toBeUndefined()
    })
  })
})
