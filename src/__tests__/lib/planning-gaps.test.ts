import { describe, it, expect } from 'vitest'
import { getPlanningGaps } from '@/lib/planning-gaps'
import type { AllotmentData } from '@/types/unified-allotment'

function plot(): AllotmentData {
  const bed = (id: string, kind: string, extra = {}) => ({ id, name: id, kind, canHavePlantings: true, ...extra })
  return {
    layout: {
      areas: [
        bed('a', 'rotation-bed'),
        bed('b', 'rotation-bed'),
        bed('asparagus', 'perennial-bed'),
        bed('full', 'rotation-bed'),
        bed('gone', 'rotation-bed', { isArchived: true }),
        bed('retired', 'rotation-bed', { retiredYear: 2026 }),
        bed('apple', 'tree'),
      ],
    },
    seasons: [
      {
        year: 2026,
        areas: [
          { areaId: 'a', rotationGroup: 'legumes', plantings: [{ id: '1', plantId: 'garlic' }] },
          {
            areaId: 'asparagus',
            plantings: [
              { id: '2', plantId: 'asparagus', varietyName: 'Gijnlim' },
              { id: '3', plantId: 'asparagus', varietyName: 'Gijnlim' },
              { id: '4', plantId: 'rhubarb', status: 'removed' },
            ],
          },
        ],
      },
      {
        year: 2027,
        areas: [
          { areaId: 'a', rotationGroup: 'brassicas', plantings: [] },
          { areaId: 'b', rotationGroup: 'alliums', plantings: [] },
          { areaId: 'full', plantings: [{ id: '5', plantId: 'kale' }] },
        ],
      },
    ],
  } as unknown as AllotmentData
}

describe('getPlanningGaps', () => {
  const gaps = getPlanningGaps(plot(), 2027)
  const suggestions = (id: string) => gaps.emptyBeds.find(b => b.area.id === id)?.suggestions

  it('counts only live beds and lists the empty ones', () => {
    expect(gaps.totalBeds).toBe(4)
    expect(gaps.emptyBeds.map(b => b.area.id)).toEqual(['a', 'b', 'asparagus'])
  })

  it("moves last year's crops to the bed whose rotation turn it is", () => {
    expect(suggestions('b')).toEqual([{ plantId: 'garlic' }])
  })

  it('falls back to crops from the rotation group when none were grown', () => {
    expect(suggestions('a')).toHaveLength(3)
  })

  it('offers perennials back in the same bed, once, without removed ones', () => {
    expect(suggestions('asparagus')).toEqual([{ plantId: 'asparagus', varietyName: 'Gijnlim' }])
  })

  it('treats every bed as empty when the season does not exist yet', () => {
    expect(getPlanningGaps(plot(), 2028).emptyBeds).toHaveLength(4)
  })

  it('counts a bed with a standing perennial as planted', () => {
    const data = plot()
    const bed = data.layout.areas.find(a => a.id === 'asparagus')!
    const isEmpty = () => getPlanningGaps(data, 2027).emptyBeds.some(b => b.area.id === 'asparagus')
    expect(isEmpty()).toBe(true)
    bed.primaryPlant = { plantId: 'asparagus', plantedYear: 2020, status: 'productive' }
    expect(isEmpty()).toBe(false)
    bed.primaryPlant = { plantId: 'asparagus', plantedYear: 2020, status: 'removed' }
    expect(isEmpty()).toBe(true)
    bed.primaryPlant = { plantId: 'asparagus', plantedYear: 2028 }
    expect(isEmpty()).toBe(true)
  })
})
