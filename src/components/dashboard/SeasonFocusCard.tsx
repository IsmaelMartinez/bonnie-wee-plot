import Link from 'next/link'
import { Check, ChevronRight } from 'lucide-react'
import type { SeasonFocus } from '@/lib/season-focus'

/** The three things worth doing at this time of year, first unfinished one leading. */
export default function SeasonFocusCard({ focus }: { focus: SeasonFocus }) {
  const next = focus.steps.findIndex(s => !s.done)

  return (
    <section className="zen-card p-4 sm:p-6" aria-labelledby="season-focus-title" data-tour="season-focus">
      <h2 id="season-focus-title" className="text-xl text-zen-ink-800 mb-3">
        {focus.title}
      </h2>
      <ol className="space-y-1">
        {focus.steps.map((step, i) => (
          <li key={step.href}>
            <Link
              href={step.href}
              className={`flex items-center gap-3 p-3 min-h-[56px] rounded-zen transition ${
                i === next ? 'bg-zen-moss-50 hover:bg-zen-moss-100' : 'hover:bg-zen-stone-50'
              }`}
            >
              <span
                className={`w-7 h-7 shrink-0 rounded-full flex items-center justify-center text-sm font-medium ${
                  step.done
                    ? 'bg-zen-moss-600 text-white'
                    : 'bg-white border border-zen-stone-300 text-zen-ink-600'
                }`}
              >
                {step.done ? <Check className="w-4 h-4" aria-label="Done" /> : i + 1}
              </span>
              <span className="flex-1 min-w-0">
                <span className="block font-medium text-zen-ink-800">{step.label}</span>
                <span className="block text-sm text-zen-stone-600">{step.detail}</span>
              </span>
              <ChevronRight className="w-5 h-5 text-zen-stone-400 shrink-0" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ol>
    </section>
  )
}
