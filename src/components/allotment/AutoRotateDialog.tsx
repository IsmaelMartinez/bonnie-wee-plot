'use client'

import { ArrowRight } from 'lucide-react'
import type { RotationGroup } from '@/types/garden-planner'
import { getVegetableName } from '@/lib/vegetable-database'
import { ROTATION_GROUP_DISPLAY } from '@/lib/rotation'
import Dialog from '@/components/ui/Dialog'

interface AutoRotateDialogProps {
  isOpen: boolean
  onClose: () => void
  areaName: string
  selectedYear: number
  info: {
    previousYear: number
    previousGroup: RotationGroup
    suggestedGroup: RotationGroup
    suggestedVegetables: string[]
  }
  onRotate: (addSuggestedVegetables: boolean) => void
}

/** Rotate a bed to its next crop group. Gated by SHOW_ROTATION_SUGGESTIONS. */
export default function AutoRotateDialog({
  isOpen,
  onClose,
  areaName,
  selectedYear,
  info,
  onRotate,
}: AutoRotateDialogProps) {
  const previous = ROTATION_GROUP_DISPLAY[info.previousGroup]
  const suggested = ROTATION_GROUP_DISPLAY[info.suggestedGroup]
  const suggestedNames = info.suggestedVegetables
    .slice(0, 3)
    .map(id => getVegetableName(id))
    .filter(Boolean)

  return (
    <Dialog
      isOpen={isOpen}
      onClose={onClose}
      title="Auto-rotate Bed for Soil Health"
      description={`Rotate ${areaName} to maintain healthy soil and prevent disease buildup.`}
    >
      <div className="space-y-4">
        <div className="bg-zen-moss-50 border border-zen-moss-200 rounded-zen p-4 flex items-center justify-center gap-4">
          <div className="text-center">
            <div className="text-2xl mb-1">{previous.emoji}</div>
            <div className="text-sm font-medium text-zen-ink-700">{previous.name}</div>
            <div className="text-xs text-zen-stone-500">{info.previousYear}</div>
          </div>
          <ArrowRight className="w-6 h-6 text-zen-moss-600" />
          <div className="text-center">
            <div className="text-2xl mb-1">{suggested.emoji}</div>
            <div className="text-sm font-medium text-zen-moss-700">{suggested.name}</div>
            <div className="text-xs text-zen-moss-600">{selectedYear}</div>
          </div>
        </div>

        <div className="text-sm text-zen-stone-600">
          <p className="font-medium text-zen-ink-700 mb-1">Why rotate?</p>
          <p>
            Crop rotation prevents soil nutrient depletion and reduces pest and disease buildup.
            Each plant family uses different nutrients and attracts different pests.
          </p>
        </div>

        {suggestedNames.length > 0 && (
          <div>
            <p className="text-sm font-medium text-zen-ink-700 mb-2">
              Suggested {suggested.name.toLowerCase()} to plant:
            </p>
            <ul className="bg-zen-stone-50 rounded-zen p-3 space-y-1 text-sm text-zen-ink-700">
              {suggestedNames.map(name => (
                <li key={name}>• {name}</li>
              ))}
            </ul>
            <p className="text-xs text-zen-stone-500 mt-2">
              You can add these automatically or choose your own later.
            </p>
          </div>
        )}

        <div className="flex flex-col gap-2 pt-2">
          <button onClick={() => onRotate(true)} className="zen-btn-primary w-full">
            Rotate & Add Suggested Plants
          </button>
          <button onClick={() => onRotate(false)} className="zen-btn-secondary w-full">
            Just Rotate (I&apos;ll add plants myself)
          </button>
          <button
            onClick={onClose}
            className="w-full px-4 py-2 text-zen-stone-600 hover:text-zen-ink-800 transition text-sm"
          >
            Cancel
          </button>
        </div>
      </div>
    </Dialog>
  )
}
