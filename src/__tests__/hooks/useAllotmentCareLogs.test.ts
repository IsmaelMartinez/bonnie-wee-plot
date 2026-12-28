import { renderHook, act } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useAllotmentCareLogs } from '@/hooks/allotment/useAllotmentCareLogs'
import { createAllotmentDoc, hydrateFromJson, serializeToJson } from '@/lib/yjs/allotment-yjs'
import type { AllotmentData } from '@/types/unified-allotment'

const now = '2026-01-01T00:00:00.000Z'

function setup() {
  const { store } = createAllotmentDoc()
  hydrateFromJson(store, {
    version: 23,
    meta: { name: 'Test', createdAt: now, updatedAt: now },
    layout: { areas: [{ id: 'bed-a', name: 'Bed A', kind: 'rotation-bed', canHavePlantings: true }] },
    seasons: [2026, 2025].map(year => ({ year, status: 'current', createdAt: now, updatedAt: now, areas: [] })),
    currentYear: 2026,
    maintenanceTasks: [],
    varieties: [],
    gardenEvents: [],
  } as unknown as AllotmentData)
  const { result } = renderHook(() =>
    useAllotmentCareLogs({ data: serializeToJson(store), mutate: fn => fn(store), selectedYear: 2026 })
  )
  const logged = (year: number) =>
    serializeToJson(store).seasons.find(s => s.year === year)!.areas.flatMap(a => a.careLogs ?? [])
  return { result, logged }
}

describe('addCareLog', () => {
  it('files into the given season, or the selected one by default', () => {
    const { result, logged } = setup()
    act(() => { result.current.addCareLog('bed-a', { type: 'pest', date: '2025-06-15' }, 2025) })
    act(() => { result.current.addCareLog('bed-a', { type: 'feed', date: '2026-06-15' }) })
    expect(logged(2025).map(l => l.type)).toEqual(['pest'])
    expect(logged(2026).map(l => l.type)).toEqual(['feed'])
  })
})
