// @vitest-environment jsdom
/**
 * Unit tests for allotment-storage.ts
 *
 * Essential tests only: schema validation, data repair, and quota handling.
 * Simple CRUD operations are covered by E2E tests.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  loadAllotmentData,
  saveAllotmentData,
  initializeStorage,
  getActiveVarieties,
} from '@/services/allotment-storage'
import { AllotmentData, CURRENT_SCHEMA_VERSION } from '@/types/unified-allotment'

// Use actual current year to avoid auto-update logic during tests
const TEST_CURRENT_YEAR = new Date().getFullYear()

// Helper to create valid test data (v10 schema)
function createValidAllotmentData(overrides: Partial<AllotmentData> = {}): AllotmentData {
  return {
    version: CURRENT_SCHEMA_VERSION,
    currentYear: TEST_CURRENT_YEAR,
    meta: {
      name: 'Test Allotment',
      location: 'Test Location',
      createdAt: '2025-01-01T00:00:00.000Z',
      updatedAt: '2025-01-01T00:00:00.000Z',
    },
    layout: {
      areas: [
        {
          id: 'bed-a',
          kind: 'rotation-bed',
          name: 'Bed A',
          rotationGroup: 'legumes',
          gridPosition: { x: 0, y: 0, w: 2, h: 2 },
          canHavePlantings: true,
        },
        {
          id: 'apple-tree',
          kind: 'tree',
          name: 'Apple Tree',
          primaryPlant: { plantId: 'apple-tree', variety: 'Bramley', plantedYear: 2020 },
          gridPosition: { x: 2, y: 0, w: 1, h: 1 },
          canHavePlantings: true,
        },
      ],
    },
    seasons: [
      {
        year: TEST_CURRENT_YEAR,
        status: 'current',
        areas: [{ areaId: 'bed-a', rotationGroup: 'brassicas', plantings: [] }],
        createdAt: '2025-01-01T00:00:00.000Z',
        updatedAt: '2025-01-01T00:00:00.000Z',
      },
    ],
    varieties: [],
    ...overrides,
  }
}

describe('Schema Validation', () => {
  beforeEach(() => {
    vi.mocked(localStorage.getItem).mockClear()
    vi.mocked(localStorage.setItem).mockClear()
  })

  it('returns error when no data exists', () => {
    vi.mocked(localStorage.getItem).mockReturnValue(null)

    const result = loadAllotmentData()

    expect(result.success).toBe(false)
    expect(result.error).toBe('No data found')
  })

  it('returns error for invalid JSON', () => {
    vi.mocked(localStorage.getItem).mockReturnValue('not valid json {{{')

    const result = loadAllotmentData()

    expect(result.success).toBe(false)
    expect(result.error).toBe('Corrupted data: invalid JSON')
  })

  it('returns error for null data', () => {
    vi.mocked(localStorage.getItem).mockReturnValue('null')

    const result = loadAllotmentData()

    expect(result.success).toBe(false)
    expect(result.error).toContain('Invalid data schema')
  })

  it('returns error for non-object data', () => {
    vi.mocked(localStorage.getItem).mockReturnValue('"string"')

    const result = loadAllotmentData()

    expect(result.success).toBe(false)
    expect(result.error).toContain('Invalid data schema')
  })

  it('loads valid data successfully', () => {
    const validData = createValidAllotmentData()
    vi.mocked(localStorage.getItem).mockReturnValue(JSON.stringify(validData))

    const result = loadAllotmentData()

    expect(result.success).toBe(true)
    expect(result.data).toEqual(validData)
  })

  it('validates season structure and rejects invalid year', () => {
    const dataWithBadSeason = createValidAllotmentData({
      seasons: [{ year: 'not a number' as unknown as number, status: 'historical', areas: [], createdAt: '', updatedAt: '' }]
    })
    vi.mocked(localStorage.getItem).mockReturnValue(JSON.stringify(dataWithBadSeason))

    const result = loadAllotmentData()

    // Validation should catch this - repair should filter out bad seasons
    expect(result.success === false || result.data?.seasons.length === 0).toBe(true)
  })
})

describe('Data Repair', () => {
  beforeEach(() => {
    vi.mocked(localStorage.getItem).mockClear()
    vi.mocked(localStorage.setItem).mockClear()
  })

  it('repairs missing version field with default', () => {
    const dataWithoutVersion = { currentYear: TEST_CURRENT_YEAR, meta: { name: 'Test' }, layout: { areas: [] }, seasons: [] }
    vi.mocked(localStorage.getItem).mockReturnValue(JSON.stringify(dataWithoutVersion))

    const result = loadAllotmentData()

    // When version is missing, repair defaults to CURRENT_SCHEMA_VERSION (above minimum)
    expect(result.success).toBe(true)
    expect(result.data?.version).toBe(CURRENT_SCHEMA_VERSION)
  })

  it('repairs missing meta.name with default', () => {
    const dataWithoutMetaName = {
      version: CURRENT_SCHEMA_VERSION,
      currentYear: TEST_CURRENT_YEAR,
      meta: { location: 'Test' },
      layout: { areas: [] },
      seasons: []
    }
    vi.mocked(localStorage.getItem).mockReturnValue(JSON.stringify(dataWithoutMetaName))

    const result = loadAllotmentData()

    expect(result.success).toBe(true)
    expect(result.data?.meta.name).toBe('My Allotment')
  })

  it('repairs missing layout.areas with empty array', () => {
    const dataWithPartialLayout = {
      version: CURRENT_SCHEMA_VERSION,
      currentYear: TEST_CURRENT_YEAR,
      meta: { name: 'Test' },
      layout: {}, // Missing areas
      seasons: []
    }
    vi.mocked(localStorage.getItem).mockReturnValue(JSON.stringify(dataWithPartialLayout))

    const result = loadAllotmentData()

    expect(result.success).toBe(true)
    expect(result.data?.layout.areas).toBeDefined()
  })

  it('repairs invalid seasons array with empty array', () => {
    const dataWithInvalidSeasons = {
      version: CURRENT_SCHEMA_VERSION,
      currentYear: TEST_CURRENT_YEAR,
      meta: { name: 'Test' },
      layout: { areas: [] },
      seasons: 'not an array'
    }
    vi.mocked(localStorage.getItem).mockReturnValue(JSON.stringify(dataWithInvalidSeasons))

    const result = loadAllotmentData()

    expect(result.success).toBe(true)
    expect(result.data?.seasons).toEqual([])
  })

  it('rejects data with version below minimum supported', () => {
    const oldData = createValidAllotmentData({ version: 10 })
    vi.mocked(localStorage.getItem).mockReturnValue(JSON.stringify(oldData))

    const result = loadAllotmentData()

    expect(result.success).toBe(false)
    expect(result.error).toContain('too old')
  })
})

describe('Quota Handling', () => {
  beforeEach(() => {
    vi.mocked(localStorage.setItem).mockClear()
  })

  it('handles quota exceeded error gracefully', () => {
    const data = createValidAllotmentData()
    const quotaError = new DOMException('Quota exceeded', 'QuotaExceededError')
    Object.defineProperty(quotaError, 'code', { value: 22 })
    vi.mocked(localStorage.setItem).mockImplementation(() => { throw quotaError })

    const result = saveAllotmentData(data)

    expect(result.success).toBe(false)
    expect(result.error).toContain('Storage quota exceeded')
  })

  it('handles Firefox quota error code', () => {
    const data = createValidAllotmentData()
    const quotaError = new DOMException('Quota reached', 'NS_ERROR_DOM_QUOTA_REACHED')
    Object.defineProperty(quotaError, 'code', { value: 1014 })
    vi.mocked(localStorage.setItem).mockImplementation(() => { throw quotaError })

    const result = saveAllotmentData(data)

    expect(result.success).toBe(false)
    expect(result.error).toContain('Storage quota exceeded')
  })
})

describe('Legacy Migration', () => {
  beforeEach(() => {
    vi.mocked(localStorage.getItem).mockClear()
    vi.mocked(localStorage.setItem).mockClear()
  })

  it('creates empty allotment data if no existing data', () => {
    vi.mocked(localStorage.getItem).mockReturnValue(null)
    vi.mocked(localStorage.setItem).mockImplementation(() => {})

    const result = initializeStorage()

    expect(result.success).toBe(true)
    expect(result.data?.meta.name).toBe('My Allotment')
    expect(localStorage.setItem).toHaveBeenCalled()
  })

  it('initialized data uses v10 unified areas (empty start)', () => {
    vi.mocked(localStorage.getItem).mockReturnValue(null)
    vi.mocked(localStorage.setItem).mockImplementation(() => {})

    const result = initializeStorage()

    expect(result.success).toBe(true)
    expect(result.data?.layout.areas).toBeDefined()
    expect(Array.isArray(result.data?.layout.areas)).toBe(true)
    // Fresh install starts with no areas - users add via UI
    expect(result.data?.layout.areas.length).toBe(0)
  })

  it('seasons use areas array not beds', () => {
    vi.mocked(localStorage.getItem).mockReturnValue(null)
    vi.mocked(localStorage.setItem).mockImplementation(() => {})

    const result = initializeStorage()

    expect(result.success).toBe(true)
    if (result.data?.seasons && result.data.seasons.length > 0) {
      const season = result.data.seasons[0]
      expect(season.areas).toBeDefined()
      expect(Array.isArray(season.areas)).toBe(true)
    }
  })
})

describe('v16 to v18 migration', () => {
  beforeEach(() => {
    vi.mocked(localStorage.getItem).mockClear()
    vi.mocked(localStorage.setItem).mockClear()
  })

  it('should migrate v16 data through v17 and v18', () => {
    const v16Data = createValidAllotmentData({ version: 16 })
    vi.mocked(localStorage.getItem).mockReturnValue(JSON.stringify(v16Data))

    const result = loadAllotmentData()

    expect(result.success).toBe(true)
    expect(result.data?.version).toBe(CURRENT_SCHEMA_VERSION)
    expect(result.data?.customTasks).toEqual([])
    expect(result.data?.compost).toEqual([])
  })

  it('should migrate v17 data to v18', () => {
    const v17Data = createValidAllotmentData({ version: 17, customTasks: [] })
    vi.mocked(localStorage.getItem).mockReturnValue(JSON.stringify(v17Data))

    const result = loadAllotmentData()

    expect(result.success).toBe(true)
    expect(result.data?.version).toBe(CURRENT_SCHEMA_VERSION)
    expect(result.data?.compost).toEqual([])
  })
})

describe('v20 migration: planting status repair', () => {
  beforeEach(() => {
    vi.mocked(localStorage.getItem).mockClear()
    vi.mocked(localStorage.setItem).mockClear()
  })

  it('promotes stale planned plantings with sowDate to active', () => {
    const v19Data = createValidAllotmentData({
      version: 19,
      customTasks: [],
      seasons: [
        {
          year: TEST_CURRENT_YEAR,
          status: 'current',
          areas: [
            {
              areaId: 'bed-a',
              rotationGroup: 'brassicas',
              plantings: [
                {
                  id: 'p1',
                  plantId: 'lettuce',
                  status: 'planned',
                  sowDate: '2026-04-06',
                },
              ],
            },
          ],
          createdAt: '2025-01-01T00:00:00.000Z',
          updatedAt: '2025-01-01T00:00:00.000Z',
        },
      ],
    })
    vi.mocked(localStorage.getItem).mockReturnValue(JSON.stringify(v19Data))

    const result = loadAllotmentData()

    expect(result.success).toBe(true)
    const planting = result.data?.seasons[0].areas[0].plantings[0]
    expect(planting?.status).toBe('active')
  })

  it('preserves removed status during repair', () => {
    const v19Data = createValidAllotmentData({
      version: 19,
      customTasks: [],
      seasons: [
        {
          year: TEST_CURRENT_YEAR,
          status: 'current',
          areas: [
            {
              areaId: 'bed-a',
              rotationGroup: 'brassicas',
              plantings: [
                {
                  id: 'p1',
                  plantId: 'lettuce',
                  status: 'removed',
                  sowDate: '2026-04-06',
                },
              ],
            },
          ],
          createdAt: '2025-01-01T00:00:00.000Z',
          updatedAt: '2025-01-01T00:00:00.000Z',
        },
      ],
    })
    vi.mocked(localStorage.getItem).mockReturnValue(JSON.stringify(v19Data))

    const result = loadAllotmentData()
    expect(result.data?.seasons[0].areas[0].plantings[0].status).toBe('removed')
  })

  it('promotes plantings with actualHarvestEnd to harvested', () => {
    const v19Data = createValidAllotmentData({
      version: 19,
      customTasks: [],
      seasons: [
        {
          year: TEST_CURRENT_YEAR,
          status: 'current',
          areas: [
            {
              areaId: 'bed-a',
              rotationGroup: 'brassicas',
              plantings: [
                {
                  id: 'p1',
                  plantId: 'lettuce',
                  status: 'planned',
                  sowDate: '2026-04-06',
                  actualHarvestEnd: '2026-06-15',
                },
              ],
            },
          ],
          createdAt: '2025-01-01T00:00:00.000Z',
          updatedAt: '2025-01-01T00:00:00.000Z',
        },
      ],
    })
    vi.mocked(localStorage.getItem).mockReturnValue(JSON.stringify(v19Data))

    const result = loadAllotmentData()
    expect(result.data?.seasons[0].areas[0].plantings[0].status).toBe('harvested')
  })

  it('leaves truly planned plantings (no dates) alone', () => {
    const v19Data = createValidAllotmentData({
      version: 19,
      customTasks: [],
      seasons: [
        {
          year: TEST_CURRENT_YEAR,
          status: 'current',
          areas: [
            {
              areaId: 'bed-a',
              rotationGroup: 'brassicas',
              plantings: [
                { id: 'p1', plantId: 'lettuce', status: 'planned' },
              ],
            },
          ],
          createdAt: '2025-01-01T00:00:00.000Z',
          updatedAt: '2025-01-01T00:00:00.000Z',
        },
      ],
    })
    vi.mocked(localStorage.getItem).mockReturnValue(JSON.stringify(v19Data))

    const result = loadAllotmentData()
    expect(result.data?.seasons[0].areas[0].plantings[0].status).toBe('planned')
  })
})

describe('Query Filtering with Archive Status', () => {
  it('getActiveVarieties returns only non-archived varieties by default', () => {
    const data = createValidAllotmentData({
      varieties: [
        {
          id: 'var-1',
          plantId: 'peas',
          name: 'Active Pea',
          seedsByYear: {},
          isArchived: false,
        },
        {
          id: 'var-2',
          plantId: 'beans',
          name: 'Archived Bean',
          seedsByYear: {},
          isArchived: true,
        },
        {
          id: 'var-3',
          plantId: 'carrots',
          name: 'Carrot (no flag)',
          seedsByYear: {},
        }
      ]
    })

    const active = getActiveVarieties(data)

    expect(active.length).toBe(2)
    expect(active.map((v: { id: string }) => v.id)).toEqual(['var-1', 'var-3'])
  })

  it('getActiveVarieties includes archived when includeArchived is true', () => {
    const data = createValidAllotmentData({
      varieties: [
        {
          id: 'var-1',
          plantId: 'peas',
          name: 'Active Pea',
          seedsByYear: {},
          isArchived: false,
        },
        {
          id: 'var-2',
          plantId: 'beans',
          name: 'Archived Bean',
          seedsByYear: {},
          isArchived: true,
        }
      ]
    })

    const all = getActiveVarieties(data, true)

    expect(all.length).toBe(2)
    expect(all.map((v: { id: string }) => v.id)).toEqual(['var-1', 'var-2'])
  })

  it('getActiveVarieties handles missing varieties array', () => {
    const data = createValidAllotmentData({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      varieties: undefined as any,
    })

    const active = getActiveVarieties(data)

    expect(active).toEqual([])
  })
})
