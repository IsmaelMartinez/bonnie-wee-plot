/**
 * Allotment Storage Service
 *
 * Barrel file re-exporting the storage helpers that hooks and components use.
 * Live writes go through `mutate(fn)` on the Yjs store, not through here.
 */

// Legacy localStorage blob: seed, restore hand-off and import
export {
  loadAllotmentData,
  saveAllotmentData,
  getStorageStats,
  clearAllotmentData,
  initializeStorage,
} from './storage-core'

// Schema migration for imported data
export { migrateSchemaForImport } from './storage-migrations'

// Season lookups
export { getAvailableYears, getSeasonByYear } from './season-operations'

// Area season, planting, note and garden event lookups
export {
  getAreaSeason,
  getPlantingsForArea,
  getAreaNotes,
  getGardenEvents,
} from './planting-operations'

// Area lookups and rotation history
export {
  getAreaById,
  getAllAreas,
  getAreasByKind,
  getRotationBeds,
  isBedLikeKind,
  getRotationHistory,
  getRecentRotation,
} from './area-queries'

// Variety queries
export {
  getVarieties,
  getActiveVarieties,
  hasSeedsForYear,
  getVarietiesForYear,
  getSuppliers,
  getTotalSpendForYear,
  getAvailableVarietyYears,
  getSeedsStatsForYear,
} from './variety-operations'

// Care logs, harvest totals and area temporal filtering
export {
  getCareLogsForArea,
  getAllCareLogsForArea,
  getDaysSinceLastCareLog,
  getHarvestTotal,
  wasAreaActiveInYear,
} from './area-mutations'

// Custom and maintenance task queries
export {
  getCustomTasks,
  getMaintenanceTasks,
  getTasksForArea,
  getTasksForMonth,
} from './task-operations'

// Compost queries (over a CompostData view of AllotmentData.compost)
export {
  getCompostPileById,
  getCompostPilesByStatus,
  getActiveCompostPiles,
  getCompostPilesNeedingTurn,
} from './compost-operations'
