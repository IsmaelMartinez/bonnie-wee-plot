import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { GET } from '@/app/api/health/route'
import { resetHealthCache } from '@/lib/health-check'

const ENV_KEYS = [
  'UPSTASH_REDIS_REST_URL',
  'UPSTASH_REDIS_REST_TOKEN',
  'NEXT_PUBLIC_SUPABASE_URL',
  'NEXT_PUBLIC_SUPABASE_ANON_KEY',
] as const

describe('GET /api/health', () => {
  const savedEnv: Record<string, string | undefined> = {}
  const fetchMock = vi.fn()

  beforeEach(() => {
    for (const key of ENV_KEYS) {
      savedEnv[key] = process.env[key]
      delete process.env[key]
    }
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
    resetHealthCache()
  })

  afterEach(() => {
    for (const key of ENV_KEYS) {
      if (savedEnv[key] === undefined) delete process.env[key]
      else process.env[key] = savedEnv[key]
    }
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('reports dependencies unavailable and makes no calls when unconfigured', async () => {
    const response = await GET()
    const body = await response.json()

    expect(response.status).toBe(200)
    expect(body.status).toBe('healthy')
    expect(body.redis).toBe('unavailable')
    expect(body.supabase).toBe('unavailable')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('pings Supabase with the anon key and reports ok', async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co'
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key'
    fetchMock.mockResolvedValue(new Response('[]', { status: 200 }))

    const body = await (await GET()).json()

    expect(body.supabase).toBe('ok')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://example.supabase.co/rest/v1/allotments?select=user_id&limit=1')
    expect(init.headers).toEqual({ apikey: 'anon-key', Authorization: 'Bearer anon-key' })
  })

  it('stays healthy when the Supabase ping fails', async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://paused.supabase.co'
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key'
    fetchMock.mockRejectedValue(new TypeError('fetch failed'))

    const response = await GET()
    const body = await response.json()

    expect(response.status).toBe(200)
    expect(body.status).toBe('healthy')
    expect(body.supabase).toBe('unavailable')
  })

  it('reports Supabase unavailable on a non-2xx response', async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co'
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key'
    fetchMock.mockResolvedValue(new Response('', { status: 503 }))

    const body = await (await GET()).json()
    expect(body.supabase).toBe('unavailable')
  })

  it('pings Redis and Supabase together when both are configured', async () => {
    process.env.UPSTASH_REDIS_REST_URL = 'https://redis.example'
    process.env.UPSTASH_REDIS_REST_TOKEN = 'redis-token'
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co'
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key'
    fetchMock.mockImplementation(async () => new Response('ok', { status: 200 }))

    const body = await (await GET()).json()

    expect(body.redis).toBe('ok')
    expect(body.supabase).toBe('ok')
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock.mock.calls.map(c => c[0])).toContain('https://redis.example/ping')
  })

  describe('dependency cache', () => {
    function configureBoth() {
      process.env.UPSTASH_REDIS_REST_URL = 'https://redis.example'
      process.env.UPSTASH_REDIS_REST_TOKEN = 'redis-token'
      process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co'
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key'
    }

    it('reuses an all-ok result for a minute, then pings again', async () => {
      vi.useFakeTimers()
      configureBoth()
      fetchMock.mockImplementation(async () => new Response('ok', { status: 200 }))

      await GET()
      await GET()
      await GET()
      expect(fetchMock).toHaveBeenCalledTimes(2)

      vi.advanceTimersByTime(59_000)
      await GET()
      expect(fetchMock).toHaveBeenCalledTimes(2)

      vi.advanceTimersByTime(2_000)
      const body = await (await GET()).json()
      expect(fetchMock).toHaveBeenCalledTimes(4)
      expect(body.supabase).toBe('ok')
    })

    it('holds a failing result only briefly, so keep-alive retries reach the dependency', async () => {
      vi.useFakeTimers()
      configureBoth()
      fetchMock.mockImplementation(async () => new Response('', { status: 503 }))

      expect((await (await GET()).json()).supabase).toBe('unavailable')
      await GET()
      expect(fetchMock).toHaveBeenCalledTimes(2)

      // The keep-alive workflow retries 20 seconds apart.
      fetchMock.mockImplementation(async () => new Response('ok', { status: 200 }))
      vi.advanceTimersByTime(20_000)
      const body = await (await GET()).json()
      expect(fetchMock).toHaveBeenCalledTimes(4)
      expect(body.supabase).toBe('ok')
      expect(body.redis).toBe('ok')
    })

    it('shares one round of pings between concurrent requests', async () => {
      configureBoth()
      fetchMock.mockImplementation(async () => new Response('ok', { status: 200 }))

      await Promise.all([GET(), GET(), GET(), GET()])
      expect(fetchMock).toHaveBeenCalledTimes(2)
    })
  })
})
