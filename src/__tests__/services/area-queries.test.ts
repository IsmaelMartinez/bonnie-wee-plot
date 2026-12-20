/**
 * isBedLikeKind — the single area-kind → selection-category predicate.
 *
 * Grid clicks (AllotmentGrid), deep-link selection (useAllotmentAreas),
 * and both detail switchers (ItemDetailSwitcher, MobileAreaBottomSheet)
 * all route through this predicate, so its truth table is the routing
 * contract: bed-like kinds set selectedBedId, render BedDetailPanel, and
 * expose the Add Planting flow.
 */
import { describe, expect, it } from 'vitest'
import { isBedLikeKind } from '@/services/allotment-storage'
import type { AreaKind } from '@/types/unified-allotment'

describe('isBedLikeKind', () => {
  it.each(['rotation-bed', 'perennial-bed', 'other'] as AreaKind[])(
    'returns true for %s',
    kind => {
      expect(isBedLikeKind(kind)).toBe(true)
    }
  )

  it.each(['tree', 'berry', 'herb', 'infrastructure'] as AreaKind[])(
    'returns false for %s',
    kind => {
      expect(isBedLikeKind(kind)).toBe(false)
    }
  )

  it('returns false for undefined (unresolved area)', () => {
    expect(isBedLikeKind(undefined)).toBe(false)
  })
})
