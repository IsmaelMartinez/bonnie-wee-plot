'use client'

/**
 * Quick Log — the Season Observer's 15-second capture path.
 *
 * The hard requirement (build brief §4): logging one event must take under
 * 15 seconds on a phone, one-handed, outdoors, in bad light. So: big tap
 * targets, the active bed kept selected between saves, date defaulting to
 * today, everything past "bed + event" optional. Writes go straight to the
 * Yjs/IndexedDB store, which is already offline-first — no signal needed;
 * it syncs when the allotment gets a bar of reception.
 *
 * Observations and harvests are stored as CareLogEntry rows on the season
 * their date falls in (schema v23). Nothing here computes agronomy — capture only.
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import {
  Sprout,
  Package,
  Bug,
  ShieldAlert,
  Droplets,
  Leaf,
  Scissors,
  AlertTriangle,
  StickyNote,
  Flower2,
  Camera,
  Check,
  ClipboardList,
  MapPin,
} from 'lucide-react'
import { useAllotment } from '@/hooks/useAllotment'
import { getVegetableById } from '@/lib/vegetable-database'
import type { CareLogType, NewCareLogEntry, ObservationSeverity } from '@/types/unified-allotment'
import type { Area } from '@/types/unified-allotment'
import { getPlantingsForArea } from '@/services/planting-operations'
import { normalizeLogDate, todayLocalISO } from '@/lib/log-date'

interface EventConfig {
  type: CareLogType
  label: string
  icon: typeof Sprout
  /** Ask for a 1-3 severity (pest/disease/damage). */
  needsSeverity?: boolean
  /** Show quantity + unit inputs (harvest). */
  isHarvest?: boolean
}

// Ordered by how often you reach for them mid-season, most common first.
const EVENTS: EventConfig[] = [
  { type: 'harvest', label: 'Harvest', icon: Package, isHarvest: true },
  { type: 'germinated', label: 'Germinated', icon: Sprout },
  { type: 'flowering', label: 'Flowering', icon: Flower2 },
  { type: 'pest', label: 'Pest', icon: Bug, needsSeverity: true },
  { type: 'disease', label: 'Disease', icon: ShieldAlert, needsSeverity: true },
  { type: 'water', label: 'Watered', icon: Droplets },
  { type: 'feed', label: 'Fed', icon: Leaf },
  { type: 'thinned', label: 'Thinned', icon: Scissors },
  { type: 'bolted', label: 'Bolted', icon: AlertTriangle },
  { type: 'damage', label: 'Damage', icon: AlertTriangle, needsSeverity: true },
  // Free-form note maps to the existing 'observation' care-log type — we don't
  // keep a separate near-identical 'note' type (simplicity-first).
  { type: 'observation', label: 'Note', icon: StickyNote },
]

const SEVERITY_LABELS: Record<ObservationSeverity, string> = {
  1: 'Minor',
  2: 'Moderate',
  3: 'Severe',
}

// today() aliases the shared helper so the JSX below reads the same as before.
const today = todayLocalISO

export default function QuickLogPage() {
  const {
    data,
    isLoading,
    currentSeason,
    getAllAreas,
    addCareLog,
  } = useAllotment({ season: 'calendar' })

  const [bedId, setBedId] = useState<string | null>(null)
  const [event, setEvent] = useState<EventConfig | null>(null)
  const [date, setDate] = useState<string>(today())
  const [note, setNote] = useState('')
  const [severity, setSeverity] = useState<ObservationSeverity>(2)
  const [quantity, setQuantity] = useState('')
  // Deliberately limited to kg + count for the fast one-handed path. Both are
  // drawn from HarvestTracker's unit vocabulary (kg/lbs/count/bunches/baskets),
  // so /log never introduces a unit the rest of the app doesn't use (e.g.
  // grams). It doesn't enforce a single unit across a bed's entries — that
  // stays the user's choice, same as HarvestTracker.
  const [unit, setUnit] = useState<'kg' | 'count'>('kg')
  const [plantingId, setPlantingId] = useState<string | null>(null)
  const [savedFlash, setSavedFlash] = useState<string | null>(null)
  const flashTimeout = useRef<ReturnType<typeof setTimeout> | null>(null)

  // An entry is filed into the season its date falls in, so last year's gaps can
  // be filled just by picking a date. Computed per render (not memoized) so
  // today() stays current if the page is left open past midnight.
  const todayStr = today()
  const years = data?.seasons.map(s => s.year) ?? []
  const minDate = years.length > 0 ? `${Math.min(...years)}-01-01` : undefined
  // Not clamped to minDate: a date before the first season must reach the
  // hasSeason check below, not be moved into a year it did not happen in.
  const logDate = normalizeLogDate(date, todayStr)
  const logYear = Number(logDate.slice(0, 4))
  const hasSeason = years.includes(logYear)

  // Clear a pending flash timeout on unmount so it never fires on an
  // unmounted component.
  useEffect(() => () => {
    if (flashTimeout.current) clearTimeout(flashTimeout.current)
  }, [])

  // Beds that can hold plantings, with the active ones (something planted this
  // season) surfaced first so the muddy-thumb path lands on the right bed fast.
  const beds = useMemo(() => {
    const all = getAllAreas().filter((a: Area) => a.canHavePlantings && !a.isArchived)
    const activeCount = (a: Area) => (currentSeason?.areas?.find(s => s.areaId === a.id)?.plantings?.length ?? 0)
    return [...all].sort((a, b) => {
      const diff = activeCount(b) - activeCount(a)
      if (diff !== 0) return diff
      return a.name.localeCompare(b.name)
    })
  }, [getAllAreas, currentSeason])

  // What was growing in the chosen bed that season — lets an observation name a crop.
  const bedPlantings = data && bedId ? getPlantingsForArea(data, logYear, bedId) : []
  // A crop picked before the date moved to another season no longer applies.
  const cropId = bedPlantings.some(p => p.id === plantingId) ? plantingId : null

  const selectedBed = beds.find(b => b.id === bedId) ?? null

  const resetForNextEntry = () => {
    setEvent(null)
    setNote('')
    setSeverity(2)
    setQuantity('')
    setPlantingId(null)
    // Keep bedId and date — you usually log several things in one bed on one visit.
  }

  const handleSave = () => {
    if (!bedId || !event || !hasSeason) return

    // Show what was stored if the typed date had to be corrected.
    if (logDate !== date) setDate(logDate)

    const entry: NewCareLogEntry = {
      type: event.type,
      date: logDate,
    }
    const trimmed = note.trim()
    if (trimmed) entry.description = trimmed
    if (event.needsSeverity) entry.severity = severity
    if (cropId) entry.plantingId = cropId
    if (event.isHarvest) {
      const qty = parseFloat(quantity)
      if (!Number.isNaN(qty) && qty > 0) {
        entry.quantity = qty
        entry.unit = unit
      }
    }

    addCareLog(bedId, entry, logYear)

    const cropName = cropId
      ? getVegetableById(bedPlantings.find(p => p.id === cropId)?.plantId ?? '')?.name
      : undefined
    setSavedFlash(`${event.label}${cropName ? ` · ${cropName}` : ''} logged in ${selectedBed?.name ?? 'bed'}`)
    // Reset the flash timer on each save so a rapid second save doesn't get its
    // confirmation cleared early by the previous save's timeout.
    if (flashTimeout.current) clearTimeout(flashTimeout.current)
    flashTimeout.current = setTimeout(() => setSavedFlash(null), 2500)
    resetForNextEntry()
  }

  if (isLoading) {
    return (
      <div className="min-h-screen bg-zen-stone-50 flex items-center justify-center">
        <p className="text-zen-stone-500">Loading…</p>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-zen-stone-50 zen-texture">
      <div className="container mx-auto px-4 py-8 max-w-2xl">
        <header className="mb-6">
          <div className="flex items-center gap-3 mb-1">
            <ClipboardList className="w-6 h-6 text-zen-moss-600" />
            <h1 className="text-zen-ink-900">Quick Log</h1>
          </div>
          <p className="text-zen-stone-500">Tap a bed, tap what happened.</p>
        </header>

        {savedFlash && (
          <div
            role="status"
            className="mb-4 flex items-center gap-2 rounded-zen bg-zen-moss-100 border border-zen-moss-300 px-4 py-3 text-zen-moss-800"
          >
            <Check className="w-5 h-5 shrink-0" />
            <span className="text-sm font-medium">{savedFlash}</span>
          </div>
        )}

        {beds.length === 0 ? (
          <div className="zen-card p-6 text-center">
            <MapPin className="w-8 h-8 text-zen-water-400 mx-auto mb-3" />
            <p className="text-zen-stone-600 mb-4">
              You need a bed before you can log anything.
            </p>
            <Link href="/allotment" className="zen-btn-primary">
              <MapPin className="w-4 h-4" />
              Set up my allotment
            </Link>
          </div>
        ) : (
          <>
            {/* Step 1 — pick the bed */}
            <section className="mb-6" aria-label="Choose a bed">
              <h2 className="text-sm font-medium text-zen-ink-700 mb-2">Which bed?</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {beds.map(bed => {
                  const active = bedId === bed.id
                  return (
                    <button
                      key={bed.id}
                      onClick={() => {
                        setBedId(bed.id)
                        setPlantingId(null)
                      }}
                      aria-pressed={active}
                      className={`min-h-[56px] rounded-zen px-3 py-2 text-left font-medium transition border ${
                        active
                          ? 'bg-zen-moss-600 text-white border-zen-moss-600'
                          : 'bg-white text-zen-ink-700 border-zen-stone-200 hover:bg-zen-stone-50'
                      }`}
                    >
                      <span className="flex items-center gap-1.5">
                        {bed.icon && <span>{bed.icon}</span>}
                        <span className="truncate">{bed.name}</span>
                      </span>
                    </button>
                  )
                })}
              </div>
            </section>

            {/* Step 2 — pick the event */}
            {bedId && (
              <section className="mb-6" aria-label="Choose an event">
                <h2 className="text-sm font-medium text-zen-ink-700 mb-2">What happened?</h2>
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                  {EVENTS.map(ev => {
                    const Icon = ev.icon
                    const active = event?.type === ev.type
                    return (
                      <button
                        key={ev.type}
                        onClick={() => setEvent(ev)}
                        aria-pressed={active}
                        className={`min-h-[72px] rounded-zen flex flex-col items-center justify-center gap-1 px-2 py-2 transition border ${
                          active
                            ? 'bg-zen-moss-600 text-white border-zen-moss-600'
                            : 'bg-white text-zen-ink-700 border-zen-stone-200 hover:bg-zen-stone-50'
                        }`}
                      >
                        <Icon className="w-6 h-6" />
                        <span className="text-xs font-medium">{ev.label}</span>
                      </button>
                    )
                  })}
                </div>
              </section>
            )}

            {/* Step 3 — details (all optional except harvest quantity is encouraged) */}
            {bedId && event && (
              <section className="zen-card p-4 mb-6" aria-label="Details">
                {/* Optional: which crop is this about */}
                {bedPlantings.length > 0 && (
                  <div className="mb-4">
                    <label className="text-sm font-medium text-zen-ink-700 mb-2 block">
                      About which crop? <span className="text-zen-stone-400 font-normal">(optional)</span>
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <button
                        onClick={() => setPlantingId(null)}
                        aria-pressed={cropId === null}
                        className={`min-h-[44px] px-3 rounded-zen text-sm border ${
                          cropId === null
                            ? 'bg-zen-ink-700 text-white border-zen-ink-700'
                            : 'bg-white text-zen-ink-700 border-zen-stone-200'
                        }`}
                      >
                        Whole bed
                      </button>
                      {bedPlantings.map(p => {
                        const veg = getVegetableById(p.plantId)
                        const label = veg?.name ?? p.plantId
                        const active = cropId === p.id
                        return (
                          <button
                            key={p.id}
                            onClick={() => setPlantingId(p.id)}
                            aria-pressed={active}
                            className={`min-h-[44px] px-3 rounded-zen text-sm border ${
                              active
                                ? 'bg-zen-moss-600 text-white border-zen-moss-600'
                                : 'bg-white text-zen-ink-700 border-zen-stone-200'
                            }`}
                          >
                            {label}
                            {p.varietyName ? ` · ${p.varietyName}` : ''}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )}

                {/* Harvest quantity */}
                {event.isHarvest && (
                  <div className="mb-4">
                    <label className="text-sm font-medium text-zen-ink-700 mb-2 block">
                      How much? <span className="text-zen-stone-400 font-normal">(optional)</span>
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="number"
                        inputMode="decimal"
                        min="0"
                        placeholder="Amount"
                        value={quantity}
                        onChange={e => setQuantity(e.target.value)}
                        className="flex-1 min-h-[48px] px-3 border border-zen-stone-200 rounded-zen"
                      />
                      <div className="flex rounded-zen overflow-hidden border border-zen-stone-200">
                        {(['kg', 'count'] as const).map(u => (
                          <button
                            key={u}
                            onClick={() => setUnit(u)}
                            aria-pressed={unit === u}
                            className={`min-h-[48px] px-4 text-sm font-medium ${
                              unit === u ? 'bg-zen-moss-600 text-white' : 'bg-white text-zen-ink-700'
                            }`}
                          >
                            {u}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* Severity for pest/disease/damage */}
                {event.needsSeverity && (
                  <div className="mb-4">
                    <label className="text-sm font-medium text-zen-ink-700 mb-2 block">How bad?</label>
                    <div className="flex gap-2">
                      {([1, 2, 3] as ObservationSeverity[]).map(s => (
                        <button
                          key={s}
                          onClick={() => setSeverity(s)}
                          aria-pressed={severity === s}
                          className={`flex-1 min-h-[48px] rounded-zen text-sm font-medium border ${
                            severity === s
                              ? 'bg-zen-kitsune-600 text-white border-zen-kitsune-600'
                              : 'bg-white text-zen-ink-700 border-zen-stone-200'
                          }`}
                        >
                          {s} · {SEVERITY_LABELS[s]}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Optional note */}
                <div className="mb-4">
                  <label htmlFor="log-note" className="text-sm font-medium text-zen-ink-700 mb-2 block">
                    Note <span className="text-zen-stone-400 font-normal">(optional)</span>
                  </label>
                  <input
                    id="log-note"
                    type="text"
                    placeholder="e.g. slugs on the outer leaves"
                    value={note}
                    onChange={e => setNote(e.target.value)}
                    className="w-full min-h-[48px] px-3 border border-zen-stone-200 rounded-zen"
                  />
                </div>

                {/* Date — defaults to today, tap to backdate */}
                <div className="mb-4">
                  <label htmlFor="log-date" className="text-sm font-medium text-zen-ink-700 mb-2 block">
                    When
                  </label>
                  <input
                    id="log-date"
                    type="date"
                    value={date}
                    min={minDate}
                    max={todayStr}
                    onChange={e => setDate(e.target.value)}
                    className="min-h-[48px] px-3 border border-zen-stone-200 rounded-zen"
                  />
                  {!hasSeason && (
                    <p role="alert" className="mt-2 text-sm text-zen-kitsune-800">
                      There are no records for {logYear}. Add that year on the{' '}
                      <Link href="/allotment" className="underline">Beds</Link> page first.
                    </p>
                  )}
                </div>

                <button
                  onClick={handleSave}
                  disabled={!hasSeason}
                  className="w-full min-h-[56px] rounded-zen bg-zen-moss-600 text-white font-medium text-lg flex items-center justify-center gap-2 hover:bg-zen-moss-700 transition disabled:opacity-50"
                >
                  <Check className="w-6 h-6" />
                  Save
                </button>
              </section>
            )}
          </>
        )}

        <div className="mt-6 flex items-center justify-between gap-4 text-sm">
          <Link
            href="/log/import"
            className="inline-flex items-center gap-2 min-h-[44px] text-zen-moss-700 hover:text-zen-moss-800 font-medium"
          >
            <Camera className="w-4 h-4" />
            Import from photos
          </Link>
          <span className="text-zen-stone-500">Saves offline</span>
        </div>
      </div>
    </div>
  )
}
