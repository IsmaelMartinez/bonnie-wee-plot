/**
 * Allotment grid display data: legacy bed colours and the grid item config
 * used by AllotmentGrid (react-grid-layout).
 */

import { PhysicalBedId } from '@/types/garden-planner'

// Get bed color for display
export const BED_COLORS: Record<PhysicalBedId, string> = {
  'A': '#22c55e',        // green - legumes/strawberries
  'B1': '#3b82f6',       // blue - brassicas
  'B1-prime': '#60a5fa', // light blue
  'B2': '#f59e0b',       // amber - alliums
  'B2-prime': '#fbbf24', // light amber
  'C': '#ef4444',        // red - problem
  'D': '#8b5cf6',        // violet - solanaceae
  'E': '#f87171',        // light red - problem
  'raspberries': '#ec4899' // pink - perennial
}

// ============================================================================
// GRID LAYOUT CONFIGURATION (for react-grid-layout)
// ============================================================================

type GridItemType = 'bed' | 'perennial' | 'infrastructure' | 'area' | 'tree' | 'path'

export interface GridItemConfig {
  i: string           // Unique ID
  x: number           // Grid column position
  y: number           // Grid row position  
  w: number           // Width in grid units
  h: number           // Height in grid units
  label: string       // Display label
  type: GridItemType  // Item type for styling
  icon?: string       // Emoji icon
  color?: string      // Custom background color
  bedId?: PhysicalBedId // Link to physical bed if applicable
  isProblem?: boolean // Flag for problem areas
  static?: boolean    // If true, cannot be moved/resized
}

// Default grid layout - Start empty for fresh installs
// Areas added through UI will auto-position or be manually positioned
export const DEFAULT_GRID_LAYOUT: GridItemConfig[] = []
