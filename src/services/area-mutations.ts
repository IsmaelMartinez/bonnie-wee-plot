/**
 * Area Care Logs and Temporal Queries
 *
 * Read-only care-log and harvest queries plus area temporal filtering.
 * Writes go through `mutate(fn)` on the Yjs store in the domain hooks.
 */

import {
  AllotmentData,
  Area,
  CareLogEntry,
} from '@/types/unified-allotment'
import { logger } from '@/lib/logger'
import { getAreaSeason } from './planting-operations'

// ============ CARE LOG QUERIES ============

/**
 * Get care logs for an area in a specific year
 */
export function getCareLogsForArea(
  data: AllotmentData,
  year: number,
  areaId: string
): CareLogEntry[] {
  const areaSeason = getAreaSeason(data, year, areaId)
  return areaSeason?.careLogs || []
}

/**
 * Get all care logs for an area across all years
 */
export function getAllCareLogsForArea(
  data: AllotmentData,
  areaId: string
): Array<{ year: number; entry: CareLogEntry }> {
  const result: Array<{ year: number; entry: CareLogEntry }> = []

  for (const season of data.seasons) {
    const areaSeason = season.areas.find(a => a.areaId === areaId)
    if (areaSeason?.careLogs) {
      for (const entry of areaSeason.careLogs) {
        result.push({ year: season.year, entry })
      }
    }
  }

  return result.sort((a, b) => new Date(b.entry.date).getTime() - new Date(a.entry.date).getTime())
}

/**
 * Find the most recent care log of a given type for an area.
 * Searches across all years so feeds/waterings near year boundaries are found.
 * Returns null when no matching entry exists.
 */
function getLastCareLogOfType(
  data: AllotmentData,
  areaId: string,
  type: CareLogEntry['type']
): { year: number; entry: CareLogEntry } | null {
  const all = getAllCareLogsForArea(data, areaId)
  for (const item of all) {
    if (item.entry.type === type) return item
  }
  return null
}

/**
 * Days since the most recent care log of a given type for an area.
 * Returns null when there is no prior log of that type.
 *
 * Both dates are normalised to local midnight before subtracting so DST
 * transitions don't push the count off by one, and so the YYYY-MM-DD log
 * date is interpreted in local time (not UTC, which `new Date(string)`
 * would do for a date-only ISO string).
 */
export function getDaysSinceLastCareLog(
  data: AllotmentData,
  areaId: string,
  type: CareLogEntry['type'],
  now: Date = new Date()
): number | null {
  const last = getLastCareLogOfType(data, areaId, type)
  if (!last) return null
  const [yearStr, monthStr, dayStr] = last.entry.date.split('-')
  const y = Number(yearStr)
  const m = Number(monthStr)
  const d = Number(dayStr)
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return null
  const startOfLast = new Date(y, m - 1, d)
  const startOfNow = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const ms = startOfNow.getTime() - startOfLast.getTime()
  return Math.round(ms / (24 * 60 * 60 * 1000))
}

/**
 * Get total harvest for an area in a specific year
 */
export function getHarvestTotal(
  data: AllotmentData,
  year: number,
  areaId: string
): { quantity: number; unit: string } | null {
  const careLogs = getCareLogsForArea(data, year, areaId)
  const harvests = careLogs.filter(l => l.type === 'harvest' && l.quantity !== undefined)

  if (harvests.length === 0) {
    return null
  }

  // Assume all harvests use the same unit (use first unit found)
  const unit = harvests[0].unit || 'units'
  const total = harvests.reduce((sum, h) => sum + (h.quantity || 0), 0)

  return { quantity: total, unit }
}

// ============ AREA TEMPORAL FILTERING ============

/**
 * Check if an area was active/existed in a specific year
 *
 * This function only checks temporal metadata (createdYear/retiredYear/activeYears).
 * It does NOT check isArchived - that filtering is handled by getAllAreas().
 *
 * @param area - The area to check
 * @param year - The year to check
 * @returns true if area existed in that year (based on temporal metadata only)
 */
export function wasAreaActiveInYear(area: Area, year: number): boolean {
  // Validate inputs
  if (!area || typeof area !== 'object') {
    logger.error('wasAreaActiveInYear called with invalid area', { area })
    return false
  }

  if (typeof year !== 'number' || !Number.isFinite(year) || !Number.isInteger(year)) {
    logger.error('wasAreaActiveInYear called with invalid year', {
      year,
      areaId: area.id,
      areaName: area.name
    })
    return false
  }

  // Backward compatibility: if no temporal metadata, assume always existed
  if (!area.createdYear && !area.retiredYear && !area.activeYears) {
    return true
  }

  // Explicit activeYears list takes precedence (handles edge cases)
  if (area.activeYears && area.activeYears.length > 0) {
    return area.activeYears.includes(year)
  }

  // Use createdYear/retiredYear range
  const created = area.createdYear || 0  // undefined = always existed
  const retired = area.retiredYear || Infinity  // undefined = still active

  return year >= created && year < retired
}
