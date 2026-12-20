/**
 * Task Queries
 *
 * Read-only queries for custom tasks and maintenance tasks.
 * Writes go through `mutate(fn)` on the Yjs store in the domain hooks.
 */

import {
  AllotmentData,
  CustomTask,
  MaintenanceTask,
} from '@/types/unified-allotment'

// ============ CUSTOM TASKS ============

/**
 * Get all custom tasks (newest first)
 */
export function getCustomTasks(data: AllotmentData): CustomTask[] {
  return data.customTasks || []
}

// ============ MAINTENANCE TASKS ============

/**
 * Get all maintenance tasks
 */
export function getMaintenanceTasks(data: AllotmentData): MaintenanceTask[] {
  return data.maintenanceTasks || []
}

/**
 * Get maintenance tasks for a specific area
 */
export function getTasksForArea(
  data: AllotmentData,
  areaId: string
): MaintenanceTask[] {
  return (data.maintenanceTasks || []).filter(t => t.areaId === areaId)
}

/**
 * Get maintenance tasks due in a specific month
 */
export function getTasksForMonth(
  data: AllotmentData,
  month: number
): MaintenanceTask[] {
  return (data.maintenanceTasks || []).filter(t => t.month === month)
}
