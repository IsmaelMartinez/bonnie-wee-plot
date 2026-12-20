/**
 * Area Queries
 *
 * Read-only query functions for areas, plus rotation history queries.
 */

import {
  AllotmentData,
  Area,
  AreaKind,
} from '@/types/unified-allotment'
import { RotationGroup } from '@/types/garden-planner'

// ============ AREA HELPER FUNCTIONS (v10) ============

/**
 * Get an area by ID, shortId, or name from the unified areas array.
 * Matches in order: exact ID, shortId (case-insensitive), name (case-insensitive).
 * This allows AI tools to use human-readable identifiers like "A" or "Bed A".
 */
export function getAreaById(data: AllotmentData, idOrName: string): Area | undefined {
  const areas = data.layout.areas?.filter(a => !a.isArchived) || []

  // Try exact ID match first (backward compatible)
  const byId = areas.find(a => a.id === idOrName)
  if (byId) return byId

  // Try shortId match (case-insensitive)
  const lowerInput = idOrName.toLowerCase().trim()
  const byShortId = areas.find(a => a.shortId?.toLowerCase().trim() === lowerInput)
  if (byShortId) return byShortId

  // Try name match (case-insensitive)
  return areas.find(a => a.name.toLowerCase().trim() === lowerInput)
}

/**
 * Get all areas (non-archived)
 */
export function getAllAreas(data: AllotmentData): Area[] {
  return data.layout.areas?.filter(a => !a.isArchived) || []
}

/**
 * Get areas by kind
 */
export function getAreasByKind(data: AllotmentData, kind: AreaKind): Area[] {
  return data.layout.areas?.filter(a => a.kind === kind && !a.isArchived) || []
}

/**
 * Get rotation beds (areas with kind='rotation-bed')
 */
export function getRotationBeds(data: AllotmentData): Area[] {
  return getAreasByKind(data, 'rotation-bed')
}

/**
 * Area kinds that route to the bed-like selection path: selecting one sets
 * the legacy selectedBedId, the detail UI renders BedDetailPanel, and the
 * Add Planting flow is available. 'other' is deliberately bed-like — custom
 * areas behave as plain beds without rotation tracking.
 *
 * This is the single routing predicate; grid clicks, deep-link selection,
 * and the detail switchers must all agree with it.
 */
const BED_LIKE_KINDS: ReadonlySet<AreaKind> = new Set<AreaKind>([
  'rotation-bed',
  'perennial-bed',
  'other',
])

export function isBedLikeKind(kind: AreaKind | undefined): boolean {
  return kind !== undefined && BED_LIKE_KINDS.has(kind)
}

// ============ ROTATION HISTORY ============

/**
 * Get rotation history for an area across all years
 */
export function getRotationHistory(
  data: AllotmentData,
  areaId: string
): Array<{ year: number; group: RotationGroup }> {
  return data.seasons
    .map(season => {
      const areaSeason = season.areas.find(a => a.areaId === areaId)
      return areaSeason?.rotationGroup
        ? { year: season.year, group: areaSeason.rotationGroup }
        : null
    })
    .filter((item): item is { year: number; group: RotationGroup } => item !== null)
    .sort((a, b) => b.year - a.year)
}

/**
 * Get the last N years of rotation for an area
 */
export function getRecentRotation(
  data: AllotmentData,
  areaId: string,
  years: number = 3
): RotationGroup[] {
  return getRotationHistory(data, areaId)
    .slice(0, years)
    .map(h => h.group)
}
