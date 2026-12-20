/**
 * Variety Queries
 *
 * Read-only queries over seed varieties in AllotmentData.
 * Writes go through `mutate(fn)` on the Yjs store in the domain hooks.
 */

import {
  AllotmentData,
  StoredVariety,
} from '@/types/unified-allotment'
import {
  getVarietyUsedYears,
  getVarietiesForYear as getVarietiesForYearComputed,
} from '@/lib/variety-queries'

/**
 * Get all varieties
 */
export function getVarieties(data: AllotmentData): StoredVariety[] {
  return data.varieties || []
}

/**
 * Get active (non-archived) varieties
 * @param includeArchived - if true, returns all varieties including archived
 */
export function getActiveVarieties(
  data: AllotmentData,
  includeArchived = false
): StoredVariety[] {
  const varieties = data.varieties || []
  if (includeArchived) {
    return varieties
  }
  return varieties.filter(v => !v.isArchived)
}

/**
 * Check if user has seeds for a variety in a specific year
 */
export function hasSeedsForYear(variety: StoredVariety, year: number): boolean {
  return variety.seedsByYear?.[year] === 'have'
}

/**
 * Get varieties planned or used for a specific year
 */
export function getVarietiesForYear(data: AllotmentData, year: number): StoredVariety[] {
  // Use computed query instead of yearsUsed field
  return getVarietiesForYearComputed(year, data)
}

/**
 * Get unique list of suppliers
 */
export function getSuppliers(data: AllotmentData): string[] {
  const suppliers = (data.varieties || [])
    .map(v => v.supplier)
    .filter((s): s is string => s !== undefined)
  return [...new Set(suppliers)].sort()
}

/**
 * Calculate total spend for varieties used or planned in a specific year
 */
export function getTotalSpendForYear(data: AllotmentData, year: number): number {
  const varietiesForYear = getVarietiesForYearComputed(year, data)
  return varietiesForYear
    .filter(v => v.price !== undefined)
    .reduce((sum, v) => sum + (v.price || 0), 0)
}

/**
 * Get all years that have variety data (used or tracked via seedsByYear)
 */
export function getAvailableVarietyYears(data: AllotmentData): number[] {
  const years = new Set<number>()

  // Collect years from all varieties
  for (const variety of data.varieties || []) {
    // Years where the variety is actually used in plantings
    const usedYears = getVarietyUsedYears(variety.id, data)
    usedYears.forEach(y => years.add(y))

    // Years that appear in seed status data (indicates planning/tracking)
    const seedsByYear = variety.seedsByYear || {}
    for (const yearKey of Object.keys(seedsByYear)) {
      const yearNum = Number(yearKey)
      if (!Number.isNaN(yearNum)) {
        years.add(yearNum)
      }
    }
  }

  return [...years].sort((a, b) => b - a)
}

/**
 * Get seed stats for a specific year
 */
export function getSeedsStatsForYear(
  data: AllotmentData,
  year: number
): { total: number; have: number; ordered: number; none: number } {
  const varieties = getVarietiesForYear(data, year)
  let have = 0
  let ordered = 0
  let none = 0

  for (const v of varieties) {
    const status = v.seedsByYear[year] || 'none'
    if (status === 'have') have++
    else if (status === 'ordered') ordered++
    else none++
  }

  return { total: varieties.length, have, ordered, none }
}
