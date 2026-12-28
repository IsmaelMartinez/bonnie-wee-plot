'use client'

import { useState } from 'react'
import { Plus } from 'lucide-react'
import type { NewPlanting } from '@/types/unified-allotment'
import type { PlanningGaps } from '@/lib/planning-gaps'
import { ROTATION_GROUP_DISPLAY } from '@/lib/rotation'
import { getVegetableName } from '@/lib/vegetable-database'

const VISIBLE_BEDS = 4

interface EmptyBedsCardProps {
  gaps: PlanningGaps
  year: number
  /** One-tap add of a suggested crop. */
  onAdd: (areaId: string, planting: NewPlanting) => void
  /** Open the full add form for a bed. */
  onChoose: (areaId: string) => void
}

/** Lists beds with nothing in them yet, each with one-tap crop suggestions. */
export default function EmptyBedsCard({ gaps, year, onAdd, onChoose }: EmptyBedsCardProps) {
  const [showAll, setShowAll] = useState(false)
  const { emptyBeds, totalBeds } = gaps
  if (emptyBeds.length === 0) return null

  const visible = showAll ? emptyBeds : emptyBeds.slice(0, VISIBLE_BEDS)
  const hidden = emptyBeds.length - visible.length

  return (
    <section className="zen-card p-4" aria-labelledby="empty-beds-title">
      <h2 id="empty-beds-title" className="text-base font-medium text-zen-ink-800">
        {emptyBeds.length} of {totalBeds} {totalBeds === 1 ? 'bed' : 'beds'} still empty for {year}
      </h2>
      <p className="text-sm text-zen-stone-500 mb-2">Tap a crop to add it. You can change it later.</p>

      <ul className="divide-y divide-zen-stone-100">
        {visible.map(({ area, rotationGroup, suggestions }) => (
          <li key={area.id} className="py-2 sm:flex sm:items-center sm:gap-4">
            <div className="sm:w-48 shrink-0">
              <span className="font-medium text-zen-ink-700">{area.name}</span>
              {rotationGroup && (
                <span className="text-xs text-zen-stone-500 ml-2">
                  {ROTATION_GROUP_DISPLAY[rotationGroup].name}
                </span>
              )}
            </div>
            <div className="flex flex-wrap gap-2 mt-1 sm:mt-0">
              {suggestions.map(planting => {
                const label = planting.varietyName
                  ? `${getVegetableName(planting.plantId)} · ${planting.varietyName}`
                  : getVegetableName(planting.plantId)
                return (
                  <button
                    key={label}
                    onClick={() => onAdd(area.id, planting)}
                    aria-label={`Add ${label} to ${area.name}`}
                    className="inline-flex items-center gap-1 px-3 min-h-[44px] rounded-zen text-sm bg-zen-moss-50 text-zen-moss-700 hover:bg-zen-moss-100 transition"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    {label}
                  </button>
                )
              })}
              <button
                onClick={() => onChoose(area.id)}
                aria-label={`Choose a crop for ${area.name}`}
                className="px-3 min-h-[44px] rounded-zen text-sm text-zen-ink-600 hover:bg-zen-stone-100 transition"
              >
                Choose…
              </button>
            </div>
          </li>
        ))}
      </ul>

      {hidden > 0 && (
        <button
          onClick={() => setShowAll(true)}
          className="min-h-[44px] text-sm text-zen-moss-700 hover:text-zen-moss-800"
        >
          Show {hidden} more
        </button>
      )}
    </section>
  )
}
