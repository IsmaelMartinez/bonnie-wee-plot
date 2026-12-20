// @vitest-environment jsdom
/**
 * The AI tool executor must apply a confirmed tool call as a CRDT edit on the
 * live Yjs store (the same `mutate(fn)` path the domain hooks use), not by
 * saving the legacy localStorage key and re-hydrating the whole document.
 * A whole-doc re-hydrate deletes and re-inserts every entity, so an edit made
 * concurrently on another replica is lost on merge.
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import * as Y from 'yjs'
import {
  createAllotmentDoc,
  hydrateFromJson,
  serializeToJson,
  withoutUndefined,
} from '@/lib/yjs/allotment-yjs'
import { executeToolCalls } from '@/services/ai-tool-executor'
import type { AllotmentData, Planting } from '@/types/unified-allotment'
import type { ToolCall } from '@/lib/ai-tools-schema'

function baseData(): AllotmentData {
  return {
    version: 23,
    currentYear: 2026,
    meta: {
      name: 'Test Allotment',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    layout: {
      areas: [
        { id: 'bed-a', name: 'Bed A', kind: 'rotation-bed', canHavePlantings: true },
        { id: 'bed-b', name: 'Bed B', kind: 'rotation-bed', canHavePlantings: true },
      ],
    },
    seasons: [
      {
        year: 2026,
        status: 'current',
        areas: [
          { areaId: 'bed-a', plantings: [] },
          { areaId: 'bed-b', plantings: [] },
        ],
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ],
    varieties: [],
  }
}

function toolCall(name: string, args: Record<string, unknown>): ToolCall {
  return { id: `call_${name}`, type: 'function', function: { name, arguments: JSON.stringify(args) } }
}

function plantingsIn(data: AllotmentData, areaId: string): Planting[] {
  return data.seasons[0].areas.find(a => a.areaId === areaId)?.plantings ?? []
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('AI tool executor applies tool calls as CRDT edits', () => {
  it('keeps an edit made concurrently on another replica', () => {
    // Replica A (this tab) and replica B (another device) share one lineage.
    const a = createAllotmentDoc()
    hydrateFromJson(a.store, baseData())
    const b = createAllotmentDoc()
    Y.applyUpdate(b.doc, Y.encodeStateAsUpdate(a.doc))

    // B adds an onion to Bed A while A's tool call is pending confirmation.
    b.doc.transact(() => {
      const bedA = b.store.seasons[0].areas.find(x => x.areaId === 'bed-a')!
      bedA.plantings.push(withoutUndefined({ id: 'planting-onion', plantId: 'onion' }) as Planting)
    })

    // A confirms an AI tool call adding a carrot to Bed B.
    let results: ReturnType<typeof executeToolCalls> = []
    a.doc.transact(() => {
      results = executeToolCalls([toolCall('add_planting', { areaId: 'bed-b', plantId: 'carrot' })], a.store, 2026)
    })
    expect(results[0].success).toBe(true)

    // Exchange updates both ways (what cloud sync does).
    Y.applyUpdate(a.doc, Y.encodeStateAsUpdate(b.doc))
    Y.applyUpdate(b.doc, Y.encodeStateAsUpdate(a.doc))

    for (const replica of [a, b]) {
      const data = serializeToJson(replica.store)
      expect(plantingsIn(data, 'bed-a').map(p => p.plantId)).toEqual(['onion'])
      expect(plantingsIn(data, 'bed-b').map(p => p.plantId)).toEqual(['carrot'])
    }
  })

  it('does not write the legacy localStorage key', () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem')
    const { store, doc } = createAllotmentDoc()
    hydrateFromJson(store, baseData())

    doc.transact(() => {
      executeToolCalls([toolCall('add_planting', { areaId: 'bed-a', plantId: 'carrot' })], store, 2026)
    })

    expect(setItem).not.toHaveBeenCalled()
    expect(plantingsIn(serializeToJson(store), 'bed-a')).toHaveLength(1)
  })

  it('creates the area season when the bed has none yet, and batches see earlier writes', () => {
    const data = baseData()
    data.seasons[0].areas = []
    const { store, doc } = createAllotmentDoc()
    hydrateFromJson(store, data)

    let results: ReturnType<typeof executeToolCalls> = []
    doc.transact(() => {
      results = executeToolCalls([
        toolCall('add_planting', { areaId: 'Bed A', plantId: 'carrot', sowDate: '2026-04-01' }),
        toolCall('update_planting', { areaId: 'bed-a', plantId: 'carrot', updates: { notes: 'thin later' } }),
      ], store, 2026)
    })

    expect(results.map(r => r.success)).toEqual([true, true])
    const [carrot] = plantingsIn(serializeToJson(store), 'bed-a')
    expect(carrot).toMatchObject({ plantId: 'carrot', sowDate: '2026-04-01', status: 'active', notes: 'thin later' })
    expect(carrot.id).toMatch(/^planting-/)
  })
})
