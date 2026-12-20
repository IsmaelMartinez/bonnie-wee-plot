/**
 * Planting Queries
 *
 * Read-only lookups for area seasons, plantings, notes and garden events.
 * Writes go through `mutate(fn)` on the Yjs store in the domain hooks.
 */

import {
  AllotmentData,
  AreaSeason,
  Planting,
  AreaNote,
  GardenEvent,
} from '@/types/unified-allotment'
import { getSeasonByYear } from './season-operations'

/**
 * Get a specific area's season data (v10)
 */
export function getAreaSeason(
  data: AllotmentData,
  year: number,
  areaId: string
): AreaSeason | undefined {
  const season = getSeasonByYear(data, year)
  return season?.areas?.find(a => a.areaId === areaId)
}

/**
 * Get all plantings for an area in a season (v10)
 */
export function getPlantingsForArea(
  data: AllotmentData,
  year: number,
  areaId: string
): Planting[] {
  const areaSeason = getAreaSeason(data, year, areaId)
  return areaSeason?.plantings || []
}

/**
 * Get all notes for an area in a season (v10)
 */
export function getAreaNotes(
  data: AllotmentData,
  year: number,
  areaId: string
): AreaNote[] {
  const areaSeason = getAreaSeason(data, year, areaId)
  return areaSeason?.notes || []
}

/**
 * Get all garden events
 */
export function getGardenEvents(data: AllotmentData): GardenEvent[] {
  return data.gardenEvents || []
}
