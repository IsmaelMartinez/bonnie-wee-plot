/**
 * AI Tool Executor Service
 *
 * Executes AI tool calls (function calling) against the live Yjs store.
 * Tool calls come from OpenAI's function calling API and modify garden data.
 *
 * Writes mutate the SyncedStore proxy in place, so the caller runs
 * `executeToolCalls` inside `mutate(store => ...)` (ADR 027): a confirmed
 * tool call is then one CRDT transaction that merges with concurrent edits
 * instead of a whole-document reload. Successive calls in a batch read the
 * writes of the earlier ones.
 *
 * @see docs/research/ai-inventory-management.md
 * @see src/lib/ai-tools-schema.ts
 */

import {
  AreaSeason,
  NewPlanting,
  PlantingUpdate,
  Area,
  Planting,
} from '@/types/unified-allotment'
import {
  type AllotmentStoreShape,
  assignDefined,
  withoutUndefined,
} from '@/lib/yjs/allotment-yjs'
import { generateId } from '@/lib/utils/id'
import { inferStatusFromDates } from '@/lib/planting-utils'
import {
  ToolCall,
  ToolResult,
  parseToolCallArgs,
  AddPlantingArgs,
  UpdatePlantingArgs,
  RemovePlantingArgs,
  ListAreasArgs,
} from '@/lib/ai-tools-schema'
import { getVegetableById, searchVegetables } from '@/lib/vegetable-database'
import { populateExpectedHarvest } from '@/lib/date-calculator'
// ============ ERROR HELPERS ============

/**
 * Build an error message with recovery suggestions
 */
function buildErrorWithSuggestion(
  baseError: string,
  suggestion: string
): string {
  return `${baseError}\n\n💡 Suggestion: ${suggestion}`
}

/**
 * Suggest similar plant names when a plant is not found
 */
function suggestSimilarPlants(plantId: string): string[] {
  const searchTerm = normalizePlantId(plantId)
  const results = searchVegetables(searchTerm).slice(0, 5)
  return results.map(v => v.id)
}

// ============ PLANT DISAMBIGUATION ============

export interface PlantSuggestion {
  id: string
  name: string
}

export interface PlantDisambiguationResult {
  needsDisambiguation: boolean
  originalInput: string
  resolvedPlant?: { id: string; name: string }
  suggestions?: PlantSuggestion[]
}

/**
 * Check if a plant ID needs disambiguation
 * Returns resolved plant if exact/normalized match found, or suggestions if ambiguous
 */
export function checkPlantDisambiguation(plantId: string): PlantDisambiguationResult {
  // Try exact match
  let plant = getVegetableById(plantId)
  if (plant) {
    return {
      needsDisambiguation: false,
      originalInput: plantId,
      resolvedPlant: { id: plant.id, name: plant.name },
    }
  }

  // Try normalized match
  const normalized = normalizePlantId(plantId)
  plant = getVegetableById(normalized)
  if (plant) {
    return {
      needsDisambiguation: false,
      originalInput: plantId,
      resolvedPlant: { id: plant.id, name: plant.name },
    }
  }

  // No match - get suggestions
  const searchTerm = normalizePlantId(plantId)
  const results = searchVegetables(searchTerm).slice(0, 6)

  if (results.length === 0) {
    return {
      needsDisambiguation: true,
      originalInput: plantId,
      suggestions: [],
    }
  }

  return {
    needsDisambiguation: true,
    originalInput: plantId,
    suggestions: results.map(v => ({ id: v.id, name: v.name })),
  }
}

/**
 * Normalize plant ID to handle common variations
 * - "tomatoes" -> "tomato"
 * - "Carrots" -> "carrot"
 * - "runner-beans" -> "runner-bean"
 * - "berries" -> "berry"
 */
function normalizePlantId(plantId: string): string {
  return plantId
    .toLowerCase()
    .trim()
    .replace(/ies$/, 'y')  // "berries" -> "berry" (must be before trailing 's' removal)
    .replace(/s$/, '')     // Remove trailing 's' (plurals)
}

/**
 * Execute a single tool call, mutating `store` in place. Call it inside
 * `mutate(store => ...)` so the write is one Yjs transaction.
 */
export function executeToolCall(
  toolCall: ToolCall,
  store: AllotmentStoreShape,
  currentYear: number
): ToolResult {
  const { id, function: func } = toolCall

  // Parse and validate arguments
  const parseResult = parseToolCallArgs(func.name, func.arguments)
  if (!parseResult.valid) {
    return failure(id, `Invalid arguments: ${parseResult.error}`)
  }

  try {
    switch (func.name) {
      case 'add_planting':
        return executeAddPlanting(id, parseResult.data as AddPlantingArgs, store, currentYear)
      case 'update_planting':
        return executeUpdatePlanting(id, parseResult.data as UpdatePlantingArgs, store, currentYear)
      case 'remove_planting':
        return executeRemovePlanting(id, parseResult.data as RemovePlantingArgs, store, currentYear)
      case 'list_areas':
        return executeListAreas(id, parseResult.data as ListAreasArgs, store)
      default:
        return failure(id, `Unknown function: ${func.name}`)
    }
  } catch (error) {
    return failure(id, error instanceof Error ? error.message : 'Unknown error occurred')
  }
}

/**
 * Execute multiple tool calls in sequence against the same store, so each
 * call sees the writes of the previous ones.
 */
export function executeToolCalls(
  toolCalls: ToolCall[],
  store: AllotmentStoreShape,
  currentYear: number
): ToolResult[] {
  return toolCalls.map(toolCall => executeToolCall(toolCall, store, currentYear))
}

// ============ INDIVIDUAL OPERATION HANDLERS ============

function failure(toolCallId: string, error: string): ToolResult {
  return { tool_call_id: toolCallId, success: false, error }
}

function success(toolCallId: string, result: Record<string, unknown>): ToolResult {
  return { tool_call_id: toolCallId, success: true, result }
}

function activeAreas(store: AllotmentStoreShape): Area[] {
  return store.areas.filter(a => !a.isArchived)
}

/** Resolve an area by id, short id or name (case-insensitive), ignoring archived areas. */
function findArea(store: AllotmentStoreShape, idOrName: string): Area | undefined {
  const areas = activeAreas(store)
  const lowerInput = idOrName.toLowerCase().trim()
  return (
    areas.find(a => a.id === idOrName) ??
    areas.find(a => a.shortId?.toLowerCase().trim() === lowerInput) ??
    areas.find(a => a.name.toLowerCase().trim() === lowerInput)
  )
}

function plantableAreaNames(store: AllotmentStoreShape): string[] {
  return activeAreas(store).filter(a => a.canHavePlantings).map(a => a.name)
}

function areaNotFound(toolCallId: string, store: AllotmentStoreShape, areaId: string, hint: string): ToolResult {
  const names = plantableAreaNames(store)
  const moreText = names.length > 5 ? ` and ${names.length - 5} more` : ''
  return failure(
    toolCallId,
    buildErrorWithSuggestion(
      `Area '${areaId}' not found.`,
      `Available beds: ${names.slice(0, 5).join(', ')}${moreText}. ${hint}`
    )
  )
}

function getAreaSeason(store: AllotmentStoreShape, year: number, areaId: string): AreaSeason | undefined {
  return store.seasons.find(s => s.year === year)?.areas.find(a => a.areaId === areaId)
}

function plantingNotFound(
  toolCallId: string,
  plantings: Planting[],
  plantId: string,
  areaName: string,
  year: number,
  emptyHint: string
): ToolResult {
  const plantList = plantings.map(p => getVegetableById(p.plantId)?.name || p.plantId).join(', ')
  return failure(
    toolCallId,
    buildErrorWithSuggestion(
      `No '${plantId}' found in ${areaName} for ${year}.`,
      plantList ? `Plants in this bed: ${plantList}. Did you mean one of these?` : emptyHint
    )
  )
}

function executeAddPlanting(
  toolCallId: string,
  args: AddPlantingArgs,
  store: AllotmentStoreShape,
  year: number
): ToolResult {
  const area = findArea(store, args.areaId)
  if (!area) {
    return areaNotFound(toolCallId, store, args.areaId, 'Try asking "which beds do I have?" to see all options.')
  }

  if (!area.canHavePlantings) {
    return failure(
      toolCallId,
      buildErrorWithSuggestion(
        `Area '${area.name}' is marked as infrastructure and cannot have plantings.`,
        `Try adding to a bed instead: ${plantableAreaNames(store).slice(0, 3).join(', ')}`
      )
    )
  }

  // Try to find the plant, handling common variations (plurals, case)
  const plant = getVegetableById(args.plantId) ?? getVegetableById(normalizePlantId(args.plantId))
  if (!plant) {
    const suggestions = suggestSimilarPlants(args.plantId)
    const suggestionText = suggestions.length > 0
      ? `Did you mean: ${suggestions.join(', ')}?`
      : 'Check the spelling or try a more common name.'
    return failure(
      toolCallId,
      buildErrorWithSuggestion(`Plant '${args.plantId}' not found in the database.`, suggestionText)
    )
  }

  const season = store.seasons.find(s => s.year === year)
  if (!season) {
    return failure(toolCallId, `There is no ${year} season in your garden records yet.`)
  }

  // Create the new planting (use the actual plant ID from database, not user input)
  let newPlanting: NewPlanting = {
    plantId: plant.id,
    varietyName: args.varietyName,
    sowDate: args.sowDate,
    sowMethod: args.sowMethod,
    quantity: args.quantity,
    notes: args.notes,
    status: args.sowDate ? 'active' : 'planned',
  }
  if (args.sowDate) {
    newPlanting = populateExpectedHarvest(newPlanting, plant)
  }

  // Use area.id (not args.areaId) since args.areaId might be a name
  if (!season.areas.some(a => a.areaId === area.id)) {
    season.areas.push(withoutUndefined<AreaSeason>({ areaId: area.id, plantings: [] }))
  }
  getAreaSeason(store, year, area.id)!.plantings.push(
    withoutUndefined<Planting>({ ...newPlanting, id: generateId('planting') })
  )
  season.updatedAt = new Date().toISOString()

  const displayName = args.varietyName ? `${args.varietyName} (${plant.name})` : plant.name
  return success(toolCallId, {
    message: `Added ${displayName} to ${area.name}${args.sowDate ? ` with sowing date ${args.sowDate}` : ''}`,
    areaId: area.id,
    areaName: area.name,
    plantId: plant.id,
    plantName: plant.name,
    varietyName: args.varietyName,
    sowDate: args.sowDate,
  })
}

function executeUpdatePlanting(
  toolCallId: string,
  args: UpdatePlantingArgs,
  store: AllotmentStoreShape,
  year: number
): ToolResult {
  const area = findArea(store, args.areaId)
  if (!area) {
    return areaNotFound(toolCallId, store, args.areaId, `Try asking "what's planted in Bed A?" to see your plantings.`)
  }

  const plantings = getAreaSeason(store, year, area.id)?.plantings ?? []
  const planting = findPlantingByPlantId(plantings, args.plantId)
  if (!planting) {
    return plantingNotFound(
      toolCallId, plantings, args.plantId, area.name, year,
      `This bed is empty for ${year}. Try adding a plant first, or check a different year.`
    )
  }

  const updates: PlantingUpdate = withoutUndefined({
    varietyName: args.updates.varietyName,
    sowDate: args.updates.sowDate,
    sowMethod: args.updates.sowMethod,
    transplantDate: args.updates.transplantDate,
    actualHarvestStart: args.updates.actualHarvestStart,
    actualHarvestEnd: args.updates.actualHarvestEnd,
    success: args.updates.success,
    notes: args.updates.notes,
    quantity: args.updates.quantity,
    status: args.updates.status,
  })

  // Same status inference as useAllotmentPlantings.updatePlanting.
  const datesChanged = 'sowDate' in updates || 'transplantDate' in updates || 'actualHarvestEnd' in updates
  assignDefined(planting, updates)
  if (datesChanged && !('status' in updates) && planting.status !== 'removed') {
    planting.status = inferStatusFromDates(planting)
  }
  store.seasons.find(s => s.year === year)!.updatedAt = new Date().toISOString()

  const plantName = getVegetableById(args.plantId)?.name || args.plantId
  return success(toolCallId, {
    message: `Updated ${plantName} in ${area.name}`,
    areaId: area.id,
    areaName: area.name,
    plantingId: planting.id,
    updates: args.updates,
  })
}

function executeRemovePlanting(
  toolCallId: string,
  args: RemovePlantingArgs,
  store: AllotmentStoreShape,
  year: number
): ToolResult {
  const area = findArea(store, args.areaId)
  if (!area) {
    return areaNotFound(toolCallId, store, args.areaId, `Try asking "what's in my beds?" to see your current plantings.`)
  }

  const plantings = getAreaSeason(store, year, area.id)?.plantings ?? []
  const planting = findPlantingByPlantId(plantings, args.plantId)
  if (!planting) {
    return plantingNotFound(
      toolCallId, plantings, args.plantId, area.name, year,
      `This bed is empty for ${year}. Nothing to remove.`
    )
  }

  const plantingId = planting.id
  plantings.splice(plantings.findIndex(p => p.id === plantingId), 1)
  store.seasons.find(s => s.year === year)!.updatedAt = new Date().toISOString()

  const plantName = getVegetableById(args.plantId)?.name || args.plantId
  return success(toolCallId, {
    message: `Removed ${plantName} from ${area.name}`,
    areaId: area.id,
    areaName: area.name,
    plantingId,
  })
}

function executeListAreas(
  toolCallId: string,
  args: ListAreasArgs,
  store: AllotmentStoreShape
): ToolResult {
  const areas = activeAreas(store)
    .filter(a => !args.kind || a.kind === args.kind)
    .map(area => ({
      id: area.id,
      name: area.name,
      kind: area.kind,
      canHavePlantings: area.canHavePlantings,
      description: area.description,
    }))

  return success(toolCallId, {
    message: args.kind
      ? `Found ${areas.length} ${args.kind} areas`
      : `Found ${areas.length} areas total`,
    areas,
    count: areas.length,
  })
}

// ============ HELPER FUNCTIONS ============

/**
 * Find a planting by plant ID (not planting ID)
 * The AI uses plant type (e.g., "tomato") not the internal UUID
 * Handles common variations like plurals, case differences, etc.
 */
function findPlantingByPlantId(
  plantings: Planting[],
  plantId: string
): Planting | undefined {
  // Try exact match first
  let planting = plantings.find(p => p.plantId === plantId)
  if (planting) return planting

  // Try normalized match (handles plurals, case, etc.)
  const normalizedInput = normalizePlantId(plantId)
  planting = plantings.find(p => normalizePlantId(p.plantId) === normalizedInput)
  if (planting) return planting

  // Try fuzzy matching for common variations
  // e.g., "broad-bean" vs "broadbean", "runner bean" vs "runner-bean"
  const fuzzyInput = normalizedInput.replace(/[-\s]/g, '')
  planting = plantings.find(p => {
    const fuzzyPlantId = normalizePlantId(p.plantId).replace(/[-\s]/g, '')
    return fuzzyPlantId === fuzzyInput
  })

  return planting
}

/**
 * Format tool execution results for AI follow-up message
 */
export function formatResultsForAI(results: ToolResult[]): string {
  const successful = results.filter(r => r.success)
  const failed = results.filter(r => !r.success)

  const lines: string[] = []

  if (successful.length > 0) {
    lines.push(`Successfully completed ${successful.length} operation(s):`)
    successful.forEach(r => {
      const msg = (r.result as { message?: string })?.message
      if (msg) lines.push(`- ${msg}`)
    })
  }

  if (failed.length > 0) {
    lines.push(`\nFailed ${failed.length} operation(s):`)
    failed.forEach(r => {
      lines.push(`- ${r.error}`)
    })
  }

  return lines.join('\n')
}
