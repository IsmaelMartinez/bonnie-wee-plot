/**
 * Companion planting compatibility check
 * Uses enhancedCompanions/enhancedAvoid arrays for direct ID-based lookups
 */

import { getVegetableById } from '@/lib/vegetable-database'

/**
 * Check compatibility between two vegetables
 * Returns 'good' if companion, 'bad' if avoid, 'neutral' otherwise
 * Uses direct plantId lookups on enhancedCompanions/enhancedAvoid arrays
 */
export function checkCompanionCompatibility(
  vegAId: string,
  vegBId: string
): 'good' | 'neutral' | 'bad' {
  const vegA = getVegetableById(vegAId)
  const vegB = getVegetableById(vegBId)

  if (!vegA || !vegB) return 'neutral'

  // Check if vegA avoids vegB or vice versa (bidirectional check)
  const vegAAvoids = vegA.enhancedAvoid.some(e => e.plantId === vegBId)
  const vegBAvoids = vegB.enhancedAvoid.some(e => e.plantId === vegAId)

  if (vegAAvoids || vegBAvoids) return 'bad'

  // Check if they are companions (bidirectional check)
  const vegACompanion = vegA.enhancedCompanions.some(e => e.plantId === vegBId)
  const vegBCompanion = vegB.enhancedCompanions.some(e => e.plantId === vegAId)

  if (vegACompanion || vegBCompanion) return 'good'

  return 'neutral'
}
