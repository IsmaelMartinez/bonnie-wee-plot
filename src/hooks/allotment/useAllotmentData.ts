/**
 * useAllotmentData Hook
 *
 * Core data lifecycle and year/season management. Foundation hook that
 * the other allotment hooks depend on.
 *
 * Storage engine (ADR 027): the Yjs document (`useYjsDoc`) is the
 * canonical local engine, backed by IndexedDB via `y-indexeddb`. Cloud
 * sync runs through `useCloudSync`, which exchanges the doc as binary
 * CRDT state and merges concurrent edits server-side-equivalently (Step 4;
 * no last-write-wins, no conflict dialog). Domain hooks write through
 * `mutate(fn)` against the SyncedStore proxy; there is no legacy
 * `setData`/localStorage chain any more (Step 5 retired it).
 */

'use client'

import { useState, useCallback, useMemo, useEffect, useRef } from 'react'
import {
  AllotmentData,
  SeasonRecord,
} from '@/types/unified-allotment'
import {
  initializeStorage,
  getSeasonByYear,
  getAvailableYears,
} from '@/services/allotment-storage'
import { ensureCurrentYearSeason } from '@/services/season-operations'
import { useYjsDoc } from '../useYjsDoc'
import { useCloudSync } from '../useCloudSync'
import type { SaveStatus, SyncStatus } from '@/types/storage'
import { withoutUndefined, type AllotmentStoreShape } from '@/lib/yjs/allotment-yjs'

// Re-export SaveStatus for backward compatibility
export type { SaveStatus } from '@/types/storage'

// ============ HOOK TYPES ============

/**
 * Mutate function domain hooks use to apply in-place changes against the
 * SyncedStore proxy inside a Yjs transaction.
 */
export type MutateFn = (fn: (store: AllotmentStoreShape) => void) => void

export interface UseAllotmentOptions {
  /**
   * Which season the hook reads and writes.
   * - `planning` (default): the year chosen on the plot page.
   * - `calendar`: always today's year. For pages about what is happening now
   *   (Today, This Month, Log), so planning next year never moves them.
   */
  season?: 'planning' | 'calendar'
}

export interface UseAllotmentDataReturn {
  // State
  data: AllotmentData | null
  /** Runs `fn` inside a Yjs transaction against the live SyncedStore proxy. */
  mutate: MutateFn
  currentSeason: SeasonRecord | null
  selectedYear: number
  isLoading: boolean
  error: string | null
  saveError: string | null
  saveStatus: SaveStatus
  lastSavedAt: Date | null
  isSyncedFromOtherTab: boolean
  syncStatus: SyncStatus
  syncError: string | null

  // Actions
  selectYear: (year: number) => void
  getYears: () => number[]
  reload: () => void
  flushSave: () => Promise<boolean>
  flushPush: () => Promise<void>
  clearSaveError: () => void
  cancelPendingSave: () => void
  updateMeta: (updates: Partial<AllotmentData['meta']>) => void
}

// ============ HOOK IMPLEMENTATION ============

export function useAllotmentData({ season = 'planning' }: UseAllotmentOptions = {}): UseAllotmentDataReturn {
  const [planningYear, setSelectedYear] = useState<number>(new Date().getFullYear())
  const calendarYear = new Date().getFullYear()
  const selectedYear = season === 'calendar' ? calendarYear : planningYear

  // Canonical local engine: the Yjs doc backed by IndexedDB.
  const yjs = useYjsDoc()

  // Year rollover. A doc restored from IndexedDB skips `initializeStorage()`,
  // so its legacy load-time rollover never runs on the Yjs path. This adds
  // this year's season if it is missing (built by `ensureCurrentYearSeason`,
  // so a gap year falls back to the default rotation exactly as legacy did)
  // and moves `currentYear` forward if it is behind, never backwards, so a
  // device with a fast clock cannot stop the others creating their season.
  // It writes through `mutate`, so the season is a CRDT edit that syncs. The
  // in-transaction year check keeps the consumers within one tab (which share
  // the singleton doc) to a single season; across devices, seasons are keyed
  // by year and `dedupeStore` collapses concurrent copies on merge.
  // Returns whether it changed the doc.
  const { mutate: mutateDoc, getSnapshot } = yjs
  const rollForwardToThisYear = useCallback((): boolean => {
    const snapshot = getSnapshot()
    if (!snapshot) return false
    const thisYear = new Date().getFullYear()
    const hasSeason = snapshot.seasons.some(s => s.year === thisYear)
    if (hasSeason && snapshot.currentYear >= thisYear) return false
    const season = ensureCurrentYearSeason(snapshot, thisYear).seasons.find(s => s.year === thisYear)!
    mutateDoc(store => {
      if (!store.seasons.some(s => s.year === thisYear)) {
        store.seasons.push(withoutUndefined({
          ...season,
          areas: season.areas.map(area => withoutUndefined(area)),
        }))
      }
      if (store.state.currentYear < thisYear) store.state.currentYear = thisYear
    })
    return true
  }, [getSnapshot, mutateDoc])

  // A device's first cloud sync adopts the cloud lineage, replacing the doc
  // the load-time rollover wrote to, so roll the adopted doc forward too.
  // Returning `true` makes `useCloudSync` push the change. A year the user
  // picked during this mount is kept while the adopted doc still has it.
  const pickedYearRef = useRef<number | null>(null)
  const handleLineageAdopted = useCallback((): boolean => {
    if (!rollForwardToThisYear()) return false
    const snapshot = getSnapshot()
    if (!snapshot) return true
    const picked = pickedYearRef.current
    if (picked === null || !snapshot.seasons.some(s => s.year === picked)) {
      setSelectedYear(snapshot.currentYear)
    }
    return true
  }, [getSnapshot, rollForwardToThisYear])

  // Cloud sync exchanges the Yjs doc as binary CRDT state (ADR 027 Step 4).
  // It merges remote updates into the doc (`mergeRemoteUpdate`), adopts the
  // canonical lineage on a device's first sync (`adoptRemoteUpdate`), and
  // pushes the live encoded state. The unload flush drives IndexedDB
  // persistence (`flushSave`) before the final push.
  const cloud = useCloudSync({
    data: yjs.data,
    getSnapshot: yjs.getSnapshot,
    encodeState: yjs.encodeState,
    mergeRemoteUpdate: yjs.mergeRemoteUpdate,
    adoptRemoteUpdate: yjs.adoptRemoteUpdate,
    replaceFromJson: yjs.replaceFromJson,
    hasUpdatesBeyond: yjs.hasUpdatesBeyond,
    flushLocal: yjs.flushSave,
    isSyncedFromOtherTab: yjs.isSyncedFromOtherTab,
    onLineageAdopted: handleLineageAdopted,
  })

  // Initialise `selectedYear` from the first published snapshot, rolling the
  // year forward first. That snapshot only arrives after IndexedDB has synced
  // (and any first-run seed has run), so the rollover never writes into an
  // empty doc. Read the live doc afterwards: another consumer in this tab may
  // already have rolled it forward. Runs again if the page is still open when
  // the year changes, leaving the year the user was looking at alone.
  const rolledYearRef = useRef<number | null>(null)
  useEffect(() => {
    if (!yjs.data || rolledYearRef.current === calendarYear) return
    const isFirstLoad = rolledYearRef.current === null
    rolledYearRef.current = calendarYear
    rollForwardToThisYear()
    if (isFirstLoad) setSelectedYear(getSnapshot()?.currentYear ?? yjs.data.currentYear)
  }, [yjs.data, calendarYear, getSnapshot, rollForwardToThisYear])

  // Local-save indicator. `y-indexeddb` persists each doc update
  // near-immediately, so a mutation is effectively saved the moment the
  // new snapshot publishes. Track a brief saved → idle transition so the
  // existing save affordance keeps working without the legacy 500ms
  // localStorage debounce. The first snapshot (initial load / hydration)
  // is not a user save, so it is skipped.
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle')
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null)
  const sawFirstSnapshotRef = useRef(false)
  useEffect(() => {
    if (!yjs.data) return
    if (!sawFirstSnapshotRef.current) {
      sawFirstSnapshotRef.current = true
      return
    }
    // A cross-tab / cloud update also republishes `yjs.data`; that isn't
    // a local save, so don't flash "Saved" for it. `isSyncedFromOtherTab`
    // is read but kept out of the dep array on purpose: it self-resets to
    // `false` ~3s later, and re-running on that reset (with `data`
    // unchanged) would flash a spurious "Saved".
    if (yjs.isSyncedFromOtherTab) return
    setSaveStatus('saved')
    setLastSavedAt(new Date())
    const timer = setTimeout(() => setSaveStatus('idle'), 2000)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [yjs.data])

  // Save-error surfacing. There is no separate local-save error channel
  // on the Yjs path; the one persistence failure worth showing is an
  // unavailable IndexedDB (`yjs.error`), which the allotment page renders
  // in its dismissible banner. `clearSaveError` dismisses it locally.
  const [saveErrorDismissed, setSaveErrorDismissed] = useState(false)
  const saveError = saveErrorDismissed ? null : yjs.error
  const clearSaveError = useCallback(() => setSaveErrorDismissed(true), [])

  // No debounced local save to cancel on the Yjs path.
  const cancelPendingSave = useCallback(() => {}, [])

  // Derived state: current season based on selected year
  const currentSeason = useMemo(() => {
    if (!yjs.data) return null
    return getSeasonByYear(yjs.data, selectedYear) || null
  }, [yjs.data, selectedYear])

  // ============ YEAR NAVIGATION ============

  const selectYear = useCallback((year: number) => {
    pickedYearRef.current = year
    setSelectedYear(year)
    yjs.mutate(store => {
      store.state.currentYear = year
    })
  }, [yjs])

  const getYears = useCallback(() => {
    if (!yjs.data) return []
    return getAvailableYears(yjs.data)
  }, [yjs.data])

  // ============ DATA REFRESH ============

  const reload = useCallback(() => {
    // "reload" re-reads the legacy `allotment-unified-data` snapshot
    // (written by import / restore / fresh-init flows) and re-hydrates
    // the Yjs doc from it. `useYjsDoc` runs the same pipeline on mount;
    // the explicit reload lets settings flows trigger it after an import
    // or restore overwrites that key.
    const result = initializeStorage()
    if (result.success && result.data) {
      yjs.replaceFromJson(result.data)
      setSelectedYear(result.data.currentYear)
    }
  }, [yjs])

  // ============ METADATA OPERATIONS ============

  const updateMeta = useCallback((updates: Partial<AllotmentData['meta']>) => {
    yjs.mutate(store => {
      Object.assign(store.meta, updates)
    })
  }, [yjs])

  // `flushSave` awaits IndexedDB persistence so callers see the same
  // "everything saved locally" contract the legacy chain offered.
  const flushSave = useCallback(async (): Promise<boolean> => {
    return yjs.flushSave()
  }, [yjs])

  return {
    // State
    data: yjs.data,
    mutate: yjs.mutate,
    currentSeason,
    selectedYear,
    isLoading: yjs.isLoading,
    error: yjs.error,
    saveError,
    saveStatus,
    lastSavedAt,
    isSyncedFromOtherTab: yjs.isSyncedFromOtherTab,
    syncStatus: cloud.syncStatus,
    syncError: cloud.syncError,

    // Actions
    selectYear,
    getYears,
    reload,
    flushSave,
    flushPush: cloud.flushPush,
    clearSaveError,
    cancelPendingSave,
    updateMeta,
  }
}
