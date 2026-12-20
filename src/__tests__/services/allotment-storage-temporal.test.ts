/**
 * Unit tests for temporal helper functions in allotment-storage.ts
 *
 * Tests wasAreaActiveInYear().
 *
 * Coverage includes backward compatibility, edge cases, and temporal metadata handling.
 */

import { describe, it, expect } from 'vitest'
import { Area } from '@/types/unified-allotment'
import { wasAreaActiveInYear } from '@/services/allotment-storage'

// ============ HELPER FUNCTIONS ============

function createMockArea(overrides: Partial<Area> = {}): Area {
  return {
    id: 'test-area',
    name: 'Test Area',
    kind: 'rotation-bed',
    canHavePlantings: true,
    createdAt: '2024-01-01T00:00:00.000Z',
    ...overrides,
  }
}

// ============ TESTS: wasAreaActiveInYear ============

describe('wasAreaActiveInYear()', () => {
  describe('backward compatibility - no temporal metadata', () => {
    it('returns true for areas with no temporal metadata (archival status is separate concern)', () => {
      const area = createMockArea()
      // No createdYear, retiredYear, or activeYears

      expect(wasAreaActiveInYear(area, 2023)).toBe(true)
      expect(wasAreaActiveInYear(area, 2024)).toBe(true)
      expect(wasAreaActiveInYear(area, 2025)).toBe(true)
      expect(wasAreaActiveInYear(area, 2026)).toBe(true)
    })

    it('still returns true for archived areas (archival is filtered by getAllAreas)', () => {
      const area = createMockArea({ isArchived: true })
      // Note: wasAreaActiveInYear only checks temporal metadata (createdYear/retiredYear/activeYears)
      // It does NOT check isArchived - that's handled by getAllAreas() wrapper

      expect(wasAreaActiveInYear(area, 2023)).toBe(true)
      expect(wasAreaActiveInYear(area, 2025)).toBe(true)
    })

    it('returns true for areas with createdYear even if archived (temporal check only)', () => {
      const area = createMockArea({
        createdYear: 2023,
        isArchived: true,
      })
      // wasAreaActiveInYear only checks temporal range, not archival status

      expect(wasAreaActiveInYear(area, 2024)).toBe(true)
    })
  })

  describe('createdYear only', () => {
    it('returns false for years before createdYear', () => {
      const area = createMockArea({ createdYear: 2024 })

      expect(wasAreaActiveInYear(area, 2022)).toBe(false)
      expect(wasAreaActiveInYear(area, 2023)).toBe(false)
    })

    it('returns true from createdYear onward', () => {
      const area = createMockArea({ createdYear: 2024 })

      expect(wasAreaActiveInYear(area, 2024)).toBe(true)
      expect(wasAreaActiveInYear(area, 2025)).toBe(true)
      expect(wasAreaActiveInYear(area, 2026)).toBe(true)
      expect(wasAreaActiveInYear(area, 2050)).toBe(true)
    })

    it('ignores isArchived - only checks temporal range', () => {
      const area = createMockArea({
        createdYear: 2024,
        isArchived: true,
      })
      // wasAreaActiveInYear only checks temporal metadata

      expect(wasAreaActiveInYear(area, 2024)).toBe(true)
      expect(wasAreaActiveInYear(area, 2025)).toBe(true)
    })
  })

  describe('retiredYear only', () => {
    it('returns true for years up to retiredYear', () => {
      const area = createMockArea({ retiredYear: 2024 })

      expect(wasAreaActiveInYear(area, 2022)).toBe(true)
      expect(wasAreaActiveInYear(area, 2023)).toBe(true)
    })

    it('returns false from retiredYear onward', () => {
      const area = createMockArea({ retiredYear: 2024 })

      expect(wasAreaActiveInYear(area, 2024)).toBe(false)
      expect(wasAreaActiveInYear(area, 2025)).toBe(false)
      expect(wasAreaActiveInYear(area, 2050)).toBe(false)
    })

    it('excludes year before creation with undefined createdYear', () => {
      const area = createMockArea({ retiredYear: 2024 })

      expect(wasAreaActiveInYear(area, 1900)).toBe(true) // Before year 0
      expect(wasAreaActiveInYear(area, 0)).toBe(true)
    })
  })

  describe('both createdYear and retiredYear', () => {
    it('returns true only within the range (including createdYear, excluding retiredYear)', () => {
      const area = createMockArea({
        createdYear: 2024,
        retiredYear: 2026,
      })

      expect(wasAreaActiveInYear(area, 2023)).toBe(false)
      expect(wasAreaActiveInYear(area, 2024)).toBe(true)
      expect(wasAreaActiveInYear(area, 2025)).toBe(true)
      expect(wasAreaActiveInYear(area, 2026)).toBe(false)
      expect(wasAreaActiveInYear(area, 2027)).toBe(false)
    })

    it('handles single-year areas (createdYear = retiredYear)', () => {
      const area = createMockArea({
        createdYear: 2024,
        retiredYear: 2024,
      })

      expect(wasAreaActiveInYear(area, 2024)).toBe(false) // Retired before it could be used
      expect(wasAreaActiveInYear(area, 2023)).toBe(false)
      expect(wasAreaActiveInYear(area, 2025)).toBe(false)
    })

    it('handles createdYear > retiredYear (invalid but should handle gracefully)', () => {
      const area = createMockArea({
        createdYear: 2025,
        retiredYear: 2024,
      })

      // No year satisfies: year >= 2025 AND year < 2024
      expect(wasAreaActiveInYear(area, 2023)).toBe(false)
      expect(wasAreaActiveInYear(area, 2024)).toBe(false)
      expect(wasAreaActiveInYear(area, 2025)).toBe(false)
    })
  })

  describe('explicit activeYears list (takes precedence)', () => {
    it('returns true only for years in activeYears list', () => {
      const area = createMockArea({
        activeYears: [2022, 2024, 2025],
      })

      expect(wasAreaActiveInYear(area, 2022)).toBe(true)
      expect(wasAreaActiveInYear(area, 2023)).toBe(false)
      expect(wasAreaActiveInYear(area, 2024)).toBe(true)
      expect(wasAreaActiveInYear(area, 2025)).toBe(true)
      expect(wasAreaActiveInYear(area, 2026)).toBe(false)
    })

    it('takes precedence over createdYear and retiredYear', () => {
      const area = createMockArea({
        createdYear: 2024,
        retiredYear: 2026,
        activeYears: [2024, 2025], // Different from createdYear/retiredYear range
      })

      // activeYears should be used, not the range
      expect(wasAreaActiveInYear(area, 2023)).toBe(false)
      expect(wasAreaActiveInYear(area, 2024)).toBe(true)
      expect(wasAreaActiveInYear(area, 2025)).toBe(true)
      expect(wasAreaActiveInYear(area, 2026)).toBe(false) // Not in activeYears
    })

    it('handles empty activeYears array as no metadata', () => {
      const area = createMockArea({
        activeYears: [], // Empty = no explicit years
      })

      // Should treat as having no temporal metadata
      expect(wasAreaActiveInYear(area, 2023)).toBe(true)
      expect(wasAreaActiveInYear(area, 2024)).toBe(true)
      expect(wasAreaActiveInYear(area, 2025)).toBe(true)
    })

    it('works with activeYears regardless of archival status', () => {
      const area = createMockArea({
        activeYears: [2024],
        isArchived: true,
      })

      // wasAreaActiveInYear only checks temporal logic
      expect(wasAreaActiveInYear(area, 2024)).toBe(true)
    })
  })

  describe('edge cases', () => {
    it('handles year 0 correctly', () => {
      const area = createMockArea({ createdYear: 0 })

      expect(wasAreaActiveInYear(area, 0)).toBe(true)
      expect(wasAreaActiveInYear(area, 1)).toBe(true)
    })

    it('handles very large years', () => {
      const area = createMockArea({ createdYear: 9999 })

      expect(wasAreaActiveInYear(area, 9998)).toBe(false)
      expect(wasAreaActiveInYear(area, 9999)).toBe(true)
      expect(wasAreaActiveInYear(area, 10000)).toBe(true)
    })

    it('handles negative years (BC dates - probably not used but should work)', () => {
      const area = createMockArea({ createdYear: -100 })

      expect(wasAreaActiveInYear(area, -101)).toBe(false)
      expect(wasAreaActiveInYear(area, -100)).toBe(true)
      expect(wasAreaActiveInYear(area, 0)).toBe(true)
    })

    it('treats undefined createdYear as 0 (always existed)', () => {
      const area = createMockArea({
        createdYear: undefined,
        retiredYear: 2024,
      })

      expect(wasAreaActiveInYear(area, 1900)).toBe(true)
      expect(wasAreaActiveInYear(area, 2023)).toBe(true)
      expect(wasAreaActiveInYear(area, 2024)).toBe(false)
    })

    it('treats undefined retiredYear as Infinity (still exists)', () => {
      const area = createMockArea({
        createdYear: 2024,
        retiredYear: undefined,
      })

      expect(wasAreaActiveInYear(area, 2024)).toBe(true)
      expect(wasAreaActiveInYear(area, 2025)).toBe(true)
      expect(wasAreaActiveInYear(area, 9999)).toBe(true)
    })
  })
})

// ============ TESTS: getAreasForYear ============
