import { describe, it, expect, vi, beforeEach } from 'vitest'
import { checkRateLimit, getClientIp } from '@/lib/server-rate-limiter'

// Mock @upstash/redis
const mockIncr = vi.fn()
const mockExpire = vi.fn()
const mockTtl = vi.fn()

vi.mock('@upstash/redis', () => {
  return {
    Redis: class MockRedis {
      constructor() {
        // no-op
      }
      incr = mockIncr
      expire = mockExpire
      ttl = mockTtl
    },
  }
})

describe('server-rate-limiter', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    // Set env vars so Redis is "configured"
    process.env.UPSTASH_REDIS_REST_URL = 'https://fake.upstash.io'
    process.env.UPSTASH_REDIS_REST_TOKEN = 'fake-token'
  })

  describe('checkRateLimit', () => {
    const config = {
      maxRequests: 3,
      windowSeconds: 60,
      prefix: 'test',
    }

    it('allows requests under the limit', async () => {
      mockIncr.mockResolvedValue(1)
      mockExpire.mockResolvedValue(true)
      mockTtl.mockResolvedValue(60)

      const result = await checkRateLimit('1.2.3.4', config)

      expect(result.allowed).toBe(true)
      expect(result.remaining).toBe(2) // 3 max - 1 used
      expect(mockIncr).toHaveBeenCalledWith('ratelimit:test:1.2.3.4')
    })

    it('sets TTL on first request in window', async () => {
      mockIncr.mockResolvedValue(1) // first request
      mockExpire.mockResolvedValue(true)
      mockTtl.mockResolvedValue(60)

      await checkRateLimit('1.2.3.4', config)

      expect(mockExpire).toHaveBeenCalledWith('ratelimit:test:1.2.3.4', 60)
    })

    it('does not reset TTL on subsequent requests', async () => {
      mockIncr.mockResolvedValue(2) // not first
      mockTtl.mockResolvedValue(45)

      await checkRateLimit('1.2.3.4', config)

      expect(mockExpire).not.toHaveBeenCalled()
    })

    it('blocks requests over the limit', async () => {
      mockIncr.mockResolvedValue(4) // over the limit of 3
      mockTtl.mockResolvedValue(30)

      const result = await checkRateLimit('1.2.3.4', config)

      expect(result.allowed).toBe(false)
      expect(result.remaining).toBe(0)
      expect(result.resetInSeconds).toBe(30)
    })

    it('allows exactly at the limit', async () => {
      mockIncr.mockResolvedValue(3) // exactly at limit
      mockTtl.mockResolvedValue(45)

      const result = await checkRateLimit('1.2.3.4', config)

      expect(result.allowed).toBe(true)
      expect(result.remaining).toBe(0)
    })

    it('fails open when Redis errors', async () => {
      mockIncr.mockRejectedValue(new Error('Connection refused'))

      const result = await checkRateLimit('1.2.3.4', config)

      expect(result.allowed).toBe(true)
      expect(result.remaining).toBe(3) // full quota
    })

    it('fails open for the shared "unknown" IP bucket', async () => {
      const result = await checkRateLimit('unknown', config)

      expect(result.allowed).toBe(true)
      expect(result.remaining).toBe(3)
      expect(mockIncr).not.toHaveBeenCalled()
    })

    it('allows all requests when Redis is not configured', async () => {
      delete process.env.UPSTASH_REDIS_REST_URL
      delete process.env.UPSTASH_REDIS_REST_TOKEN

      const result = await checkRateLimit('1.2.3.4', config)

      expect(result.allowed).toBe(true)
      expect(result.remaining).toBe(3)
      expect(mockIncr).not.toHaveBeenCalled()
    })

    describe('failClosed', () => {
      const strict = { ...config, failClosed: true }

      it('denies the request when a configured Redis errors', async () => {
        mockIncr.mockRejectedValue(new Error('max daily request limit exceeded'))

        const result = await checkRateLimit('user_1', strict)

        expect(result.allowed).toBe(false)
        expect(result.unavailable).toBe(true)
        expect(result.remaining).toBe(0)
        expect(result.resetInSeconds).toBeGreaterThan(0)
      })

      it('also denies when a later Redis command in the same check errors', async () => {
        mockIncr.mockResolvedValue(1)
        mockExpire.mockRejectedValue(new Error('fetch failed'))

        const result = await checkRateLimit('user_1', strict)

        expect(result.allowed).toBe(false)
        expect(result.unavailable).toBe(true)
      })

      it('still allows everything when Redis is not configured at all', async () => {
        delete process.env.UPSTASH_REDIS_REST_URL
        delete process.env.UPSTASH_REDIS_REST_TOKEN

        const result = await checkRateLimit('user_1', strict)

        expect(result.allowed).toBe(true)
        expect(result.unavailable).toBeUndefined()
        expect(mockIncr).not.toHaveBeenCalled()
      })

      it('behaves like the default while Redis is healthy', async () => {
        mockIncr.mockResolvedValue(2)
        mockTtl.mockResolvedValue(40)

        const under = await checkRateLimit('user_1', strict)
        expect(under).toEqual({ allowed: true, remaining: 1, resetInSeconds: 40 })

        mockIncr.mockResolvedValue(4)
        const over = await checkRateLimit('user_1', strict)
        expect(over.allowed).toBe(false)
        // A real limit hit is not an outage.
        expect(over.unavailable).toBeUndefined()
      })

      it('is off by default: the same Redis error fails open', async () => {
        mockIncr.mockRejectedValue(new Error('fetch failed'))

        const result = await checkRateLimit('1.2.3.4', config)

        expect(result.allowed).toBe(true)
      })
    })

    it('uses windowSeconds as fallback when TTL returns non-positive', async () => {
      mockIncr.mockResolvedValue(4)
      mockTtl.mockResolvedValue(-1) // key has no TTL

      const result = await checkRateLimit('1.2.3.4', config)

      expect(result.allowed).toBe(false)
      expect(result.resetInSeconds).toBe(60) // falls back to windowSeconds
    })
  })

  describe('getClientIp', () => {
    it('extracts rightmost IP from x-forwarded-for header', () => {
      const request = new Request('https://example.com', {
        headers: { 'x-forwarded-for': '203.0.113.50, 70.41.3.18' },
      })

      // Rightmost IP is the one added by the trusted reverse proxy
      expect(getClientIp(request)).toBe('70.41.3.18')
    })

    it('prefers x-real-ip over x-forwarded-for', () => {
      const request = new Request('https://example.com', {
        headers: {
          'x-real-ip': '192.168.1.1',
          'x-forwarded-for': '203.0.113.50, 70.41.3.18',
        },
      })

      expect(getClientIp(request)).toBe('192.168.1.1')
    })

    it('returns single IP from x-forwarded-for', () => {
      const request = new Request('https://example.com', {
        headers: { 'x-forwarded-for': '10.0.0.1' },
      })

      expect(getClientIp(request)).toBe('10.0.0.1')
    })

    it('returns "unknown" when no forwarded header', () => {
      const request = new Request('https://example.com')

      expect(getClientIp(request)).toBe('unknown')
    })
  })
})
