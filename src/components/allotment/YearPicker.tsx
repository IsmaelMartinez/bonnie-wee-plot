'use client'

import { useEffect, useRef } from 'react'
import { Plus } from 'lucide-react'

interface YearPickerProps {
  /** Years that have a season, in any order. */
  years: number[]
  selectedYear: number
  /** Today's calendar year. "Next year" is always relative to this. */
  calendarYear: number
  onSelect: (year: number) => void
  onCreate: (year: number) => void
  onDelete: (year: number) => void
}

/** The most recent year before the calendar year with no season, filling holes first. */
export function getMissingPastYear(years: number[], calendarYear: number): number {
  let year = calendarYear - 1
  while (years.includes(year)) year--
  return year
}

/**
 * Season switcher for the plot page. "Plan <next year>" sits outside the
 * scrolling list so it can never slide out of view on a phone.
 */
export default function YearPicker({
  years,
  selectedYear,
  calendarYear,
  onSelect,
  onCreate,
  onDelete,
}: YearPickerProps) {
  const selectedRef = useRef<HTMLButtonElement>(null)
  const sorted = [...years].sort((a, b) => a - b)
  const nextYear = calendarYear + 1
  const missingPastYear = getMissingPastYear(years, calendarYear)

  // Keep the chosen year visible when there are more years than fit.
  useEffect(() => {
    selectedRef.current?.scrollIntoView?.({ block: 'nearest', inline: 'center' })
  }, [selectedYear, years.length])

  return (
    <div className="zen-card p-2 sm:p-3">
      <div className="flex items-center gap-2">
        <div
          className="flex-1 min-w-0 overflow-x-auto"
          role="group"
          aria-label="Season"
        >
          <div className="flex items-center gap-2">
            {sorted.map(year => (
              <button
                key={year}
                ref={year === selectedYear ? selectedRef : undefined}
                onClick={() => onSelect(year)}
                aria-pressed={year === selectedYear}
                className={`px-4 py-2 min-h-[44px] shrink-0 rounded-zen font-medium transition ${
                  year === selectedYear
                    ? 'bg-zen-moss-600 text-white'
                    : 'bg-zen-stone-100 text-zen-ink-600 hover:bg-zen-stone-200'
                }`}
              >
                {year}
              </button>
            ))}
          </div>
        </div>

        {!years.includes(nextYear) && (
          <button
            onClick={() => onCreate(nextYear)}
            className="px-3 py-2 min-h-[44px] shrink-0 rounded-zen font-medium bg-zen-moss-100 text-zen-moss-700 hover:bg-zen-moss-200 transition flex items-center gap-1"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            Plan {nextYear}
          </button>
        )}
      </div>

      <div className="flex items-center justify-between text-xs">
        <button
          onClick={() => onCreate(missingPastYear)}
          className="min-h-[44px] px-1 text-zen-stone-500 hover:text-zen-moss-700 transition"
        >
          Add records for {missingPastYear}
        </button>
        {years.length > 1 && (
          <button
            onClick={() => onDelete(selectedYear)}
            className="min-h-[44px] px-1 text-zen-stone-500 hover:text-zen-ume-700 transition"
          >
            Delete {selectedYear}
          </button>
        )}
      </div>
    </div>
  )
}
