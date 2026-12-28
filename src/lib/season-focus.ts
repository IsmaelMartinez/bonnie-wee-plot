/**
 * What the gardener should be concentrating on at this time of year, as three
 * next steps with their current state. Drives the "Now" card on Today.
 */

import type { AllotmentData } from '@/types/unified-allotment'
import { getPlanningGaps } from '@/lib/planning-gaps'
import { getVarietiesForYear } from '@/lib/variety-queries'

export type SeasonStage = 'plan' | 'sow' | 'grow' | 'harvest'

export interface FocusStep {
  label: string
  /** Where this step stands today, or a hint when there is nothing to count. */
  detail: string
  href: string
  done?: boolean
}

export interface SeasonFocus {
  stage: SeasonStage
  title: string
  /** The season being planned: next year's from August, else this year's. */
  planYear: number
  steps: FocusStep[]
}

/** @param month 1-12 */
export function getSeasonStage(month: number): SeasonStage {
  if (month >= 11 || month === 1) return 'plan'
  if (month <= 5) return 'sow'
  if (month <= 7) return 'grow'
  return 'harvest'
}

export function getPlanYear(month: number, year: number): number {
  return month >= 8 ? year + 1 : year
}

function bedsStep(data: AllotmentData, planYear: number, label: string): FocusStep {
  const href = `/allotment?year=${planYear}`
  const { totalBeds, emptyBeds } = getPlanningGaps(data, planYear)
  if (totalBeds === 0) return { label, detail: 'Add your first bed', href }
  if (!data.seasons.some(s => s.year === planYear)) return { label, detail: 'Not started yet', href }
  const planned = totalBeds - emptyBeds.length
  return {
    label,
    detail: `${planned} of ${totalBeds} ${totalBeds === 1 ? 'bed' : 'beds'} planned`,
    href,
    done: planned === totalBeds,
  }
}

function seedsStep(data: AllotmentData, planYear: number): FocusStep {
  const label = `Sort your ${planYear} seeds`
  const href = `/seeds?year=${planYear}`
  const varieties = getVarietiesForYear(planYear, data).filter(v => !v.isArchived)
  if (varieties.length === 0) return { label, detail: 'Nothing on the list yet', href }
  const need = varieties.filter(v => (v.seedsByYear?.[planYear] ?? 'none') === 'none').length
  return {
    label,
    detail: need > 0 ? `${need} to order` : 'All sorted',
    href,
    done: need === 0,
  }
}

/** @param month 1-12 */
export function getSeasonFocus(data: AllotmentData, month: number, year: number): SeasonFocus {
  const stage = getSeasonStage(month)
  const planYear = getPlanYear(month, year)

  switch (stage) {
    case 'plan':
      return {
        stage,
        planYear,
        title: `Look back, then plan ${planYear}`,
        steps: [
          {
            label: `Look back at ${planYear - 1}`,
            detail: 'What worked, what didn’t',
            href: `/season-review?year=${planYear - 1}`,
            // Once planning is under way, planning is the step to lead with
            done: !!data.seasons.find(s => s.year === planYear)?.areas.some(a => a.plantings.length > 0),
          },
          bedsStep(data, planYear, `Plan your ${planYear} beds`),
          seedsStep(data, planYear),
        ],
      }
    case 'sow':
      return {
        stage,
        planYear,
        title: 'Get things sown',
        steps: [
          { label: 'See what to sow now', detail: 'This month’s sowing list', href: '/this-month' },
          bedsStep(data, planYear, 'Fill your beds'),
          seedsStep(data, planYear),
        ],
      }
    case 'grow':
      return {
        stage,
        planYear,
        title: 'Keep it growing',
        steps: [
          { label: 'Log what you see', detail: 'Takes a few seconds', href: '/log' },
          { label: 'Check this month’s jobs', detail: 'Sow, plant out, pick', href: '/this-month' },
          bedsStep(data, planYear, 'Fill any empty beds'),
        ],
      }
    case 'harvest':
      return {
        stage,
        planYear,
        title: 'Bring it in',
        steps: [
          { label: 'Log your harvest', detail: 'So you know what did well', href: '/log' },
          { label: 'Preserve the glut', detail: 'Freeze, pickle, store', href: '/preserving' },
          bedsStep(data, planYear, `Get ahead on ${planYear}`),
        ],
      }
  }
}
