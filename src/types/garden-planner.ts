import type { PerennialStatus } from '@/types/unified-allotment'

/**
 * Type definitions for the plant database and allotment helpers
 *
 * 1. CORE TYPES (actively used across the codebase):
 *    - VegetableCategory, Vegetable, RotationGroup, Month, WaterRequirement, DifficultyLevel
 *
 * 2. LEGACY TYPES (superseded by unified-allotment.ts, still used by the
 *    area-query compatibility wrappers):
 *    - PhysicalBedId, PhysicalBed, PermanentPlanting, InfrastructureItem
 */

// Vegetable Categories
export type VegetableCategory =
  | 'leafy-greens'
  | 'root-vegetables'
  | 'brassicas'
  | 'legumes'
  | 'solanaceae'
  | 'cucurbits'
  | 'alliums'
  | 'herbs'
  | 'berries'
  | 'fruit-trees'
  | 'annual-flowers'      // Cosmos, sunflower, zinnia, marigold
  | 'perennial-flowers'   // Lavender, echinacea, rudbeckia
  | 'bulbs'               // Tulips, daffodils, dahlias
  | 'climbers'            // Sweet peas, clematis, morning glory
  | 'green-manures'       // Clover, field beans, rye, mustard
  | 'mushrooms'           // Oyster, shiitake, lion's mane
  | 'other'               // Sweetcorn, etc.

// Sun requirements
type SunRequirement = 'full-sun' | 'partial-shade' | 'shade'

// Water requirements
export type WaterRequirement = 'low' | 'moderate' | 'high'

// Difficulty level
export type DifficultyLevel = 'beginner' | 'intermediate' | 'advanced'

// Companion relationship mechanism (why plants work well/poorly together)
export type CompanionMechanism =
  | 'pest_confusion'         // Interplanting confuses pests
  | 'pest_trap'              // Trap crop draws pests away
  | 'allelopathy'            // Chemical inhibition
  | 'nitrogen_fixation'      // Legumes fix nitrogen
  | 'physical_support'       // e.g., corn supports beans
  | 'beneficial_attraction'  // Attracts pollinators/predators
  | 'disease_suppression'    // Reduces disease incidence
  | 'nutrient_competition'   // Compete for same nutrients (avoid)
  | 'unknown'                // Traditional knowledge, mechanism unclear

// Confidence level for companion relationship claims
export type CompanionConfidence = 'proven' | 'likely' | 'traditional' | 'anecdotal'

// Enhanced companion relationship with metadata
export interface EnhancedCompanion {
  plantId: string                    // Reference to vegetable ID
  confidence: CompanionConfidence
  mechanism?: CompanionMechanism
  bidirectional: boolean             // Does the relationship work both ways?
  source?: string                    // Citation or source of information
}

// Growing requirement - indicates if plant needs protection
type GrowingRequirement = 'outdoor' | 'greenhouse' | 'windowsill' | 'polytunnel'

// Month type (1-12)
export type Month = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12

/**
 * RHS hardiness rating. H1a–H3 are frost-tender (need protection in UK winters
 * or shoulder seasons). H4 (hardy) is the default and covers most UK crops.
 *
 * Reference: https://www.rhs.org.uk/plants/trials-awards/award-of-garden-merit/rhs-hardiness-rating
 */
export type Hardiness = 'H1a' | 'H1b' | 'H1c' | 'H2' | 'H3' | 'H4' | 'H5' | 'H6' | 'H7'

// Planting information
interface PlantingInfo {
  sowIndoorsMonths: Month[]      // Months to start seeds indoors
  sowOutdoorsMonths: Month[]     // Months to direct sow outdoors
  transplantMonths: Month[]      // Months suitable for transplanting
  harvestMonths: Month[]         // Expected harvest months
  daysToHarvest: {
    min: number
    max: number
  }
}

// Care requirements
interface CareRequirements {
  sun: SunRequirement
  water: WaterRequirement
  spacing: {
    between: number    // cm between plants
    rows: number       // cm between rows
  }
  depth: number        // cm planting depth
  difficulty: DifficultyLevel
  tips: string[]
}

// Base vegetable definition from the database
export interface Vegetable {
  id: string
  name: string
  category: VegetableCategory
  description: string
  planting: PlantingInfo
  care: CareRequirements
  growingRequirement?: GrowingRequirement  // If set, indicates plant needs protection (greenhouse/windowsill)
  maintenance?: MaintenanceInfo            // For perennials/trees: pruning, feeding schedules
  careTips?: CareTip[]                     // Seasonal care tips for perennial plants
  storage?: StorageInfo                    // How to keep/preserve the harvest (informational; see Milestone C)
  perennialInfo?: PerennialInfo            // Lifecycle info for perennial plants (trees, berries, asparagus, etc.)
  rhsUrl?: string                          // RHS grow-your-own guide URL
  wikipediaUrl?: string                    // Wikipedia article URL
  botanicalName?: string                   // Scientific/Latin name
  hardiness?: Hardiness                    // RHS H1a–H7 rating; undefined treated as H4
  enhancedCompanions: EnhancedCompanion[]  // Companion relationships with metadata
  enhancedAvoid: EnhancedCompanion[]       // Avoid relationships with metadata
}

/**
 * What kind of feed a crop wants. Drives the feed-task note ("apply
 * high-potash feed") and maps to homemade feed suggestions. Absent = a
 * generic general-purpose fertiliser reminder.
 */
export type FeedType = 'high-potash' | 'high-nitrogen' | 'balanced' | 'comfrey' | 'compost'

// Maintenance info for perennials, trees, and shrubs
interface MaintenanceInfo {
  pruneMonths?: Month[]    // Months when pruning is recommended
  feedMonths?: Month[]     // Months when feeding is recommended
  mulchMonths?: Month[]    // Months when mulching is recommended
  /**
   * Cadence between feeds in days. When set with a recorded feed care log,
   * task generator emits a date-based feed reminder once this many days have
   * elapsed. Falls back to feedMonths when unset or no prior feed log.
   */
  feedFrequencyDays?: number
  /** Preferred feed (e.g. high-potash for fruiting crops). Surfaced in the feed task note. */
  feedType?: FeedType
  /**
   * Plant-specific mulching guidance (material and placement, e.g. "keep the
   * mulch clear of the crown"). Surfaced in the mulch task note; absent = a
   * generic "apply organic mulch around base" reminder. Kept on the task
   * itself (like feedType) so the advice shows where the job is listed.
   */
  mulchNote?: string
  /**
   * Cadence between waterings in days. Combined with the plant's
   * `care.water` requirement and recent rainfall to produce date-based
   * watering reminders. When unset, defaults are derived from `care.water`
   * (high=2d, moderate=4d, low=7d).
   */
  waterFrequencyDays?: number
  notes?: string[]         // Additional maintenance tips
}

/**
 * Ways to keep or preserve a harvest. Informational only (Milestone C) — no
 * tracking, no schema migration; this is static vegetable-database data.
 */
export type StorageMethod =
  | 'fresh'        // best eaten fresh, doesn't keep
  | 'fridge'       // keeps a while in the fridge
  | 'store-cool'   // keeps in a cool, dark, airy place (clamp, shed, garage)
  | 'freeze'       // freezes well (often blanched first)
  | 'dry'          // dries / dehydrates
  | 'cure'         // cure before storing (onions, garlic, squash, maincrop spuds)
  | 'pickle'       // pickle in vinegar
  | 'jam'          // jam / chutney / preserve
  | 'ferment'      // ferment (kraut, kimchi)

/**
 * Storage & preserving guidance for a crop. Surfaced read-only on plant
 * detail (Goal C2) and used for an optional glut nudge near harvest (C3).
 */
interface StorageInfo {
  /** Suitable ways to keep/preserve this crop, most useful first. */
  methods: StorageMethod[]
  /** Rough shelf life when kept fresh, in days. */
  freshDays?: number
  /** One-line practical tip, e.g. "Cure 2 weeks before storing in paper sacks". */
  tip?: string
}

// Care tip categories for perennial plant advice
type CareTipCategory = 'care' | 'harvest' | 'propagate' | 'protect' | 'plant'

/**
 * Seasonal care tip for perennial plants
 * Each tip is tagged with months and an optional lifecycle stage
 */
export interface CareTip {
  months: Month[]
  tip: string
  stage?: PerennialStatus   // 'establishing' | 'productive' | 'declining' (omit = all stages)
  category: CareTipCategory
}

/**
 * Lifecycle information for perennial plants
 * Used to track establishment period and productive lifespan
 */
export interface PerennialInfo {
  /** Years from planting until first significant harvest */
  yearsToFirstHarvest: { min: number; max: number }

  /** How many years the plant remains productive (undefined = indefinite) */
  productiveYears?: { min: number; max: number }

  /** Whether plant keeps leaves year-round */
  isEvergreen?: boolean
}

// Rotation tracking
export type RotationGroup = 
  | 'brassicas'    // Cabbage family
  | 'legumes'      // Beans, peas
  | 'roots'        // Carrots, parsnips, beetroot
  | 'solanaceae'   // Tomatoes, peppers, potatoes
  | 'alliums'      // Onions, garlic, leeks
  | 'cucurbits'    // Squash, courgettes, cucumber
  | 'permanent'    // Perennial herbs

// Category display info
export interface CategoryInfo {
  id: VegetableCategory
  name: string
  icon: string           // Lucide icon name
  color: string          // Tailwind color class
}

export const MONTH_NAMES_SHORT: Record<Month, string> = {
  1: 'Jan',
  2: 'Feb',
  3: 'Mar',
  4: 'Apr',
  5: 'May',
  6: 'Jun',
  7: 'Jul',
  8: 'Aug',
  9: 'Sep',
  10: 'Oct',
  11: 'Nov',
  12: 'Dec'
}

// Category display configuration
export const CATEGORY_INFO: CategoryInfo[] = [
  { id: 'leafy-greens', name: 'Leafy Greens', icon: 'Leaf', color: 'green' },
  { id: 'root-vegetables', name: 'Root Vegetables', icon: 'Carrot', color: 'orange' },
  { id: 'brassicas', name: 'Brassicas', icon: 'Flower2', color: 'purple' },
  { id: 'legumes', name: 'Legumes', icon: 'Bean', color: 'lime' },
  { id: 'solanaceae', name: 'Solanaceae', icon: 'Cherry', color: 'red' },
  { id: 'cucurbits', name: 'Cucurbits', icon: 'Grape', color: 'yellow' },
  { id: 'alliums', name: 'Alliums', icon: 'CircleDot', color: 'amber' },
  { id: 'herbs', name: 'Herbs', icon: 'Flower', color: 'emerald' },
  { id: 'berries', name: 'Berries', icon: 'Cherry', color: 'pink' },
  { id: 'fruit-trees', name: 'Fruit Trees', icon: 'TreeDeciduous', color: 'rose' },
  { id: 'other', name: 'Specialty Vegetables', icon: 'Sprout', color: 'slate' },
  { id: 'annual-flowers', name: 'Annual Flowers', icon: 'Flower2', color: 'fuchsia' },
  { id: 'perennial-flowers', name: 'Perennial Flowers', icon: 'Sparkles', color: 'violet' },
  { id: 'bulbs', name: 'Bulbs', icon: 'Droplet', color: 'indigo' },
  { id: 'climbers', name: 'Climbers', icon: 'Scaling', color: 'purple' },
  { id: 'green-manures', name: 'Green Manures', icon: 'Sprout', color: 'teal' },
  { id: 'mushrooms', name: 'Mushrooms', icon: 'Layers', color: 'stone' }
]

// ============ ALLOTMENT LAYOUT & HISTORY TYPES ============

/**
 * @deprecated Use Area.id (string) from unified-allotment.ts instead.
 * Kept as string alias for backward compatibility during migration.
 */
export type PhysicalBedId = string

/**
 * @deprecated Use Area.kind from unified-allotment.ts instead.
 */
export type BedStatus = 'rotation' | 'perennial'

/**
 * @deprecated Use Area from unified-allotment.ts instead.
 * Physical bed in the allotment layout (legacy type for migration)
 */
export interface PhysicalBed {
  id: PhysicalBedId
  name: string                    // e.g., "Bed A - Legumes"
  description?: string
  status: BedStatus               // Whether bed is in rotation or perennial
  gridPosition?: {                // Optional - not all beds have precise grid positions
    startRow: number
    startCol: number
    endRow: number
    endCol: number
  }
  rotationGroup?: RotationGroup   // Primary rotation group for this bed
}

/**
 * @deprecated Use Area from unified-allotment.ts instead.
 * Permanent plantings (fruit trees, berries, etc.) - legacy type for migration
 */
export interface PermanentPlanting {
  id: string
  name: string                    // e.g., "Apple Tree (North)"
  type: 'fruit-tree' | 'berry' | 'perennial-veg' | 'herb'
  plantId?: string                // Reference to vegetable database
  variety?: string                // e.g., "Discovery"
  plantedYear?: number
  gridPosition?: {
    row: number
    col: number
  }
  notes?: string
}

/**
 * @deprecated Use Area from unified-allotment.ts instead.
 * Infrastructure items (shed, compost, paths) - legacy type for migration
 */
export interface InfrastructureItem {
  id: string
  type: 'shed' | 'compost' | 'water-butt' | 'path' | 'greenhouse' | 'pond' | 'wildlife' | 'other'
  name: string
  gridPosition?: {
    startRow: number
    startCol: number
    endRow: number
    endCol: number
  }
}

// Success rating for plantings
export type PlantingSuccess = 'excellent' | 'good' | 'fair' | 'poor'

// ============ UNIFIED ITEM SELECTION TYPES ============

/**
 * Type discriminator for allotment items (unified selection system)
 * v10: All items are now 'area' type
 * @deprecated v9 types kept for backward compatibility
 */
export type AllotmentItemType = 'area' | 'bed' | 'permanent' | 'infrastructure'

/**
 * Reference to any item in the allotment (for unified selection)
 * In v10, all items are areas
 */
export interface AllotmentItemRef {
  type: AllotmentItemType
  id: string
}
