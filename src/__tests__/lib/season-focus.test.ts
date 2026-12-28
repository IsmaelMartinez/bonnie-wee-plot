import { describe, it, expect } from 'vitest'
import { getPlanYear, getSeasonFocus, getSeasonStage } from '@/lib/season-focus'
import type { AllotmentData } from '@/types/unified-allotment'

function plot(overrides: Partial<Record<'areas' | 'seasons' | 'varieties', unknown[]>> = {}): AllotmentData {
  return {
    layout: {
      areas: overrides.areas ?? [
        { id: 'a', name: 'A', kind: 'rotation-bed', canHavePlantings: true },
        { id: 'b', name: 'B', kind: 'rotation-bed', canHavePlantings: true },
      ],
    },
    seasons: overrides.seasons ?? [],
    varieties: overrides.varieties ?? [],
  } as unknown as AllotmentData
}

describe('season focus', () => {
  it('moves through the year', () => {
    const stages = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(getSeasonStage)
    expect(stages).toEqual([
      'plan', 'sow', 'sow', 'sow', 'sow', 'grow', 'grow',
      'harvest', 'harvest', 'harvest', 'plan', 'plan',
    ])
  })

  it('plans next year in December and the same season in January', () => {
    expect(getPlanYear(12, 2026)).toBe(2027)
    expect(getPlanYear(1, 2027)).toBe(2027)
    expect(getSeasonFocus(plot(), 12, 2026).title).toBe(getSeasonFocus(plot(), 1, 2027).title)
  })

  it('says when next year has not been started, and links straight to it', () => {
    const beds = getSeasonFocus(plot(), 12, 2026).steps[1]
    expect(beds).toMatchObject({ detail: 'Not started yet', href: '/allotment?year=2027' })
    expect(beds.done).toBeFalsy()
  })

  it('counts planned beds and seeds to order', () => {
    const planting = [{ id: '1', plantId: 'kale' }]
    const varieties = [
      { id: 'v1', plantId: 'kale', name: 'Nero', seedsByYear: { 2027: 'none' } },
      { id: 'v2', plantId: 'leek', name: 'Musselburgh', seedsByYear: { 2027: 'have' } },
    ]
    const half = plot({ varieties, seasons: [{ year: 2027, areas: [{ areaId: 'a', plantings: planting }] }] })
    const [lookBack, beds, seeds] = getSeasonFocus(half, 12, 2026).steps
    expect(lookBack.done).toBe(true)
    expect(beds).toMatchObject({ detail: '1 of 2 beds planned', done: false })
    expect(seeds).toMatchObject({ detail: '1 to order', done: false, href: '/seeds?year=2027' })
  })

  it('does not call an empty plot finished', () => {
    const beds = getSeasonFocus(plot({ areas: [] }), 12, 2026).steps[1]
    expect(beds.detail).toBe('Add your first bed')
    expect(beds.done).toBeFalsy()
  })
})
