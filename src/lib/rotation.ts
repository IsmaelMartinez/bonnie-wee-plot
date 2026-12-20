/**
 * Crop Rotation Module
 *
 * Rotation-group helpers based on RHS four-year rotation guidance with
 * extended groups. Used by the allotment page, bed detail panels, season
 * creation and the (flag-gated) auto-rotate suggestion.
 */

import { RotationGroup } from '@/types/garden-planner'
import { vegetables } from '@/lib/vegetable-database'

// ============ CONSTANTS ============

/**
 * Standard rotation sequence (extends RHS four-year rotation)
 * RHS: Legumes → Brassicas → Potatoes → Roots → (repeat)
 * Extended with alliums and cucurbits for comprehensive planning
 */
const ROTATION_SEQUENCE: Record<RotationGroup, RotationGroup> = {
  'legumes': 'brassicas',      // Year 1 → 2 (RHS): Brassicas use nitrogen fixed by legumes
  'brassicas': 'solanaceae',   // Year 2 → 3 (RHS): Potatoes after brassicas
  'solanaceae': 'roots',       // Year 3 → 4 (RHS): Roots after potatoes
  'roots': 'alliums',          // Year 4 → Extended: Alliums clean soil
  'alliums': 'legumes',        // Extended → Year 1: Back to legumes to fix nitrogen
  'cucurbits': 'legumes',      // Flexible (RHS) - start fresh with legumes
  'permanent': 'permanent'     // Permanent plantings don't rotate
}

/**
 * Display names for rotation groups (text only)
 * Aligned with RHS guidance
 */
export const ROTATION_GROUP_NAMES: Record<RotationGroup, string> = {
  'brassicas': 'Brassicas (Cabbage, Radish, Swede, Turnip)',
  'legumes': 'Legumes (Beans & Peas)',
  'roots': 'Roots (Carrot, Beetroot, Parsnip)',
  'solanaceae': 'Potatoes (Tomato Family)',
  'alliums': 'Alliums (Onion Family)',
  'cucurbits': 'Cucurbits (Squash Family)',
  'permanent': 'Flexible/Permanent'
}

/**
 * Display info for rotation groups (with emoji and color)
 */
export const ROTATION_GROUP_DISPLAY: Record<RotationGroup, { name: string; emoji: string; color: string }> = {
  'legumes': { name: 'Legumes', emoji: '🥜', color: 'green' },
  'brassicas': { name: 'Brassicas', emoji: '🥬', color: 'purple' },
  'roots': { name: 'Roots', emoji: '🥕', color: 'orange' },
  'solanaceae': { name: 'Nightshades', emoji: '🥔', color: 'red' },
  'alliums': { name: 'Alliums', emoji: '🧅', color: 'amber' },
  'cucurbits': { name: 'Cucurbits', emoji: '🎃', color: 'yellow' },
  'permanent': { name: 'Permanent', emoji: '🌳', color: 'emerald' }
}

// ============ CORE FUNCTIONS ============

/**
 * Get vegetables suitable for a specific rotation group
 */
export function getVegetablesForRotationGroup(group: RotationGroup): string[] {
  const categoryMap: Record<RotationGroup, string[]> = {
    'legumes': ['legumes'],
    'brassicas': ['brassicas'],                    // Now includes radish, swede, turnip per RHS
    'roots': ['root-vegetables'],                  // Pure roots only (no leafy greens)
    'solanaceae': ['solanaceae'],
    'alliums': ['alliums'],
    'cucurbits': ['cucurbits'],
    'permanent': ['herbs', 'berries', 'fruit-trees', 'leafy-greens', 'other']  // Flexible crops per RHS
  }

  const categories = categoryMap[group] || []
  return vegetables
    .filter(v => categories.includes(v.category))
    .map(v => v.id)
}

/**
 * Get the ideal next rotation group
 */
export function getNextRotationGroup(currentGroup: RotationGroup): RotationGroup {
  return ROTATION_SEQUENCE[currentGroup] || 'legumes'
}
