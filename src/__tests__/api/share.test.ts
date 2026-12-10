/**
 * POST /api/share — the endpoint is anonymous and writes to Redis, so these
 * tests pin what it refuses to store: oversized bodies, anything that is not
 * an allotment export, and unknown top-level keys.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { CURRENT_SCHEMA_VERSION } from '@/types/unified-allotment'
import { MAX_SHARE_BODY_BYTES, shareRequestSchema } from '@/lib/validations/share'

const mockSet = vi.fn()
const mockExists = vi.fn()
vi.mock('@upstash/redis', () => ({
  Redis: class MockRedis {
    set = mockSet
    exists = mockExists
  },
}))

vi.mock('@/lib/server-rate-limiter', () => ({
  checkRateLimit: vi.fn(async () => ({ allowed: true, remaining: 9, resetInSeconds: 0 })),
  getClientIp: () => '203.0.113.7',
}))

vi.stubEnv('UPSTASH_REDIS_REST_URL', 'https://fake.upstash.io')
vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', 'fake-token')

const { POST } = await import('@/app/api/share/route')

/** A current-version export with one of everything the type allows. */
function validAllotment(): Record<string, unknown> {
  return {
    version: CURRENT_SCHEMA_VERSION,
    currentYear: 2026,
    meta: {
      name: 'Bonnie Wee Plot',
      location: 'Edinburgh, Scotland',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-06-01T00:00:00Z',
      setupCompleted: true,
    },
    layout: {
      areas: [{ id: 'bed-a', name: 'Bed A', kind: 'rotation-bed', gridPosition: { x: 0, y: 0, w: 2, h: 2 } }],
    },
    seasons: [
      {
        year: 2026,
        status: 'current',
        areas: [{ areaId: 'bed-a', plantings: [{ id: 'p1', plantId: 'peas', notes: 'sown late' }] }],
      },
    ],
    varieties: [{ id: 'v1', plantId: 'peas', name: 'Kelvedon Wonder' }],
    customTasks: [{ id: 't1', title: 'Fix the gate' }],
    maintenanceTasks: [],
    gardenEvents: [{ id: 'e1', type: 'feed', date: '2026-05-01' }],
    compost: [{ id: 'c1', name: 'Bay 1' }],
  }
}

function post(body: unknown, headers: Record<string, string> = {}): NextRequest {
  return new NextRequest('http://localhost:3000/api/share', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
}

describe('POST /api/share', () => {
  beforeEach(() => {
    mockSet.mockReset()
    mockExists.mockReset()
    mockSet.mockResolvedValue('OK')
    mockExists.mockResolvedValue(0)
  })

  it('stores a real allotment export unchanged, nested fields included', async () => {
    const allotment = validAllotment()

    const response = await POST(post({ allotment, expirationMinutes: 60 }))
    const data = await response.json()

    expect(response.status).toBe(200)
    expect(data.code).toMatch(/^[A-Z2-9]{6}$/)
    expect(data.expiresInSeconds).toBe(3600)
    expect(mockSet).toHaveBeenCalledTimes(1)
    const [key, value, options] = mockSet.mock.calls[0]
    expect(key).toBe(`share:${data.code}`)
    expect(JSON.parse(value).allotment).toEqual(allotment)
    expect(options).toEqual({ ex: 3600 })
  })

  it('accepts an export with only the required fields', async () => {
    const response = await POST(
      post({
        allotment: {
          version: CURRENT_SCHEMA_VERSION,
          currentYear: 2026,
          meta: { name: 'New plot' },
          layout: { areas: [] },
          seasons: [],
        },
      })
    )

    expect(response.status).toBe(200)
  })

  it('refuses a body over the size cap with 413 and stores nothing', async () => {
    const allotment = validAllotment()
    ;(allotment.meta as Record<string, unknown>).notes = 'x'.repeat(MAX_SHARE_BODY_BYTES)

    const response = await POST(post({ allotment }))

    expect(response.status).toBe(413)
    expect(mockSet).not.toHaveBeenCalled()
  })

  it('measures bytes, not characters, against the cap', async () => {
    const allotment = validAllotment()
    // 3 bytes each in UTF-8: under the cap by character count, over by bytes.
    ;(allotment.meta as Record<string, unknown>).notes = '\u20ac'.repeat(MAX_SHARE_BODY_BYTES / 2)

    const response = await POST(post({ allotment }))

    expect(response.status).toBe(413)
    expect(mockSet).not.toHaveBeenCalled()
  })

  it('refuses on a declared Content-Length over the cap', async () => {
    const response = await POST(
      post({ allotment: validAllotment() }, { 'Content-Length': String(MAX_SHARE_BODY_BYTES + 1) })
    )

    expect(response.status).toBe(413)
    expect(mockSet).not.toHaveBeenCalled()
  })

  it('refuses unknown top-level keys instead of storing them', async () => {
    const response = await POST(post({ allotment: { ...validAllotment(), payload: 'anything at all' } }))
    const data = await response.json()

    expect(response.status).toBe(400)
    expect(data.error).toBe('Invalid allotment data')
    expect(mockSet).not.toHaveBeenCalled()
  })

  it('refuses extra keys beside the allotment', async () => {
    const response = await POST(post({ allotment: validAllotment(), blob: 'x' }))

    expect(response.status).toBe(400)
    expect(mockSet).not.toHaveBeenCalled()
  })

  it.each([
    ['a non-object', 'hello'],
    ['an array of seasons that are not objects', { ...validAllotment(), seasons: ['a', 'b'] }],
    ['a non-numeric version', { ...validAllotment(), version: '23' }],
    ['a missing meta name', { ...validAllotment(), meta: {} }],
    ['an over-long name', { ...validAllotment(), meta: { name: 'n'.repeat(201) } }],
    ['too many seasons', { ...validAllotment(), seasons: Array.from({ length: 101 }, (_, i) => ({ year: 1900 + i, areas: [] })) }],
  ])('refuses %s', async (_label, allotment) => {
    const response = await POST(post({ allotment }))

    expect(response.status).toBe(400)
    expect(mockSet).not.toHaveBeenCalled()
  })

  it('still applies the import validator on top of the schema', async () => {
    // Passes the schema (areas are objects) but has a duplicate area id.
    const allotment = validAllotment()
    allotment.layout = {
      areas: [
        { id: 'bed-a', name: 'Bed A', kind: 'rotation-bed' },
        { id: 'bed-a', name: 'Bed B', kind: 'rotation-bed' },
      ],
    }

    const response = await POST(post({ allotment }))
    const data = await response.json()

    expect(response.status).toBe(400)
    expect(JSON.stringify(data.details)).toMatch(/duplicate id/)
    expect(mockSet).not.toHaveBeenCalled()
  })

  it('answers 400, not 500, for a body that is not JSON', async () => {
    const response = await POST(post('not json{'))

    expect(response.status).toBe(400)
  })

  it('keeps the existing message for a non-numeric expiry', async () => {
    const response = await POST(post({ allotment: validAllotment(), expirationMinutes: '60' }))
    const data = await response.json()

    expect(response.status).toBe(400)
    expect(data.error).toBe('expirationMinutes must be a number')
  })

  it('caps the expiry at seven days', async () => {
    const response = await POST(post({ allotment: validAllotment(), expirationMinutes: 999_999 }))
    const data = await response.json()

    expect(data.expiresInSeconds).toBe(7 * 24 * 60 * 60)
  })
})

describe('shareRequestSchema', () => {
  it('lists every top-level key of AllotmentData', () => {
    // A compile-time guard would be nicer; this at least fails loudly when a
    // key is added to the fixture's source of truth without the schema.
    expect(shareRequestSchema.safeParse({ allotment: validAllotment() }).success).toBe(true)
  })
})
