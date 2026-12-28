/**
 * Planning gaps: which beds still have nothing in them for a season, with a few
 * crops worth putting there. Feeds the plot page's "beds still empty" card and
 * the Today page's planning progress.
 */

import type { AllotmentData, Area, NewPlanting } from '@/types/unified-allotment'
import type { RotationGroup } from '@/types/garden-planner'
import { getAllAreas, isBedLikeKind } from '@/services/area-queries'
import { wasAreaActiveInYear } from '@/services/area-mutations'
import { getVegetablesForRotationGroup } from '@/lib/rotation'

const MAX_SUGGESTIONS = 3

export interface EmptyBed {
  area: Area
  rotationGroup?: RotationGroup
  suggestions: NewPlanting[]
}

export interface PlanningGaps {
  totalBeds: number
  emptyBeds: EmptyBed[]
}

/** A perennial recorded on the bed itself needs no planting row each year. */
function hasStandingPlant({ primaryPlant }: Area, year: number): boolean {
  return !!primaryPlant?.plantId
    && primaryPlant.status !== 'removed'
    && (primaryPlant.plantedYear ?? year) <= year
}

export function getPlanningGaps(data: AllotmentData, year: number): PlanningGaps {
  const season = data.seasons.find(s => s.year === year)
  const lastSeason = data.seasons.find(s => s.year === year - 1)
  const lastYearCrops = new Set(
    lastSeason?.areas.flatMap(a => a.plantings.map(p => p.plantId)) ?? []
  )

  const beds = getAllAreas(data).filter(
    a => isBedLikeKind(a.kind) && a.canHavePlantings !== false && wasAreaActiveInYear(a, year)
  )

  const emptyBeds: EmptyBed[] = []
  for (const area of beds) {
    const areaSeason = season?.areas.find(a => a.areaId === area.id)
    if (areaSeason?.plantings.length || hasStandingPlant(area, year)) continue

    let suggestions: NewPlanting[] = []
    let rotationGroup: RotationGroup | undefined
    if (area.kind === 'rotation-bed') {
      // The crops this gardener already grows, moved on to the bed whose turn
      // it is; the group's own crops when they grew none of it last year.
      rotationGroup = areaSeason?.rotationGroup ?? area.rotationGroup
      const groupCrops = rotationGroup ? getVegetablesForRotationGroup(rotationGroup) : []
      const grown = groupCrops.filter(id => lastYearCrops.has(id))
      suggestions = (grown.length > 0 ? grown : groupCrops).map(plantId => ({ plantId }))
    } else if (area.kind === 'perennial-bed') {
      // Perennials stay put, so offer back whatever stood here last year.
      const previous = lastSeason?.areas.find(a => a.areaId === area.id)?.plantings ?? []
      const seen = new Set<string>()
      for (const { plantId, varietyName, status } of previous) {
        const key = `${plantId}::${varietyName ?? ''}`
        if (status === 'removed' || seen.has(key)) continue
        seen.add(key)
        suggestions.push(varietyName ? { plantId, varietyName } : { plantId })
      }
    }
    emptyBeds.push({ area, rotationGroup, suggestions: suggestions.slice(0, MAX_SUGGESTIONS) })
  }

  return { totalBeds: beds.length, emptyBeds }
}
