import { z } from 'zod'

/**
 * Validation for POST /api/share.
 *
 * The endpoint is anonymous and writes to the project's Redis for up to seven
 * days, so the body has to look like an allotment export and nothing else.
 * `validateAllotmentData` (the import validator) only checks a loose skeleton
 * and ignores unknown keys, which is right for tolerant imports but would let
 * the endpoint store arbitrary JSON. This schema adds:
 *
 * - a closed set of top-level keys, mirroring `AllotmentData` in
 *   `src/types/unified-allotment.ts` (add new top-level fields here too, or
 *   sharing rejects them);
 * - bounded collection sizes;
 * - container types for every known field.
 *
 * Nested records stay loose on purpose: their shape changes with schema
 * migrations and the receiving client validates and migrates them anyway. The
 * byte cap below is what bounds their total size.
 */

/**
 * Largest request body accepted, in bytes. A heavily used multi-year plot
 * exports at well under 200 KB; Upstash's free tier rejects values over 1 MB.
 */
export const MAX_SHARE_BODY_BYTES = 512 * 1024

const MAX_SEASONS = 100
const MAX_AREAS = 500
const MAX_RECORDS = 5000
const MAX_NAME_LENGTH = 200

const record = z.looseObject({})
const records = (max: number) => z.array(record).max(max)

const sharedAllotmentSchema = z.strictObject({
  version: z.number().int().min(1).max(1000),
  currentYear: z.number().int().min(1900).max(2200),
  meta: z.looseObject({
    name: z.string().max(MAX_NAME_LENGTH),
    location: z.string().max(MAX_NAME_LENGTH).optional(),
  }),
  layout: z.looseObject({
    areas: records(MAX_AREAS).optional(),
  }),
  seasons: records(MAX_SEASONS),
  varieties: records(MAX_RECORDS).optional(),
  customTasks: records(MAX_RECORDS).optional(),
  maintenanceTasks: records(MAX_RECORDS).optional(),
  gardenEvents: records(MAX_RECORDS).optional(),
  compost: records(MAX_RECORDS).optional(),
})

export const shareRequestSchema = z.strictObject({
  allotment: sharedAllotmentSchema,
  // Range and rounding are applied by the route; this only rejects
  // non-numbers (NaN would otherwise reach the Redis EX option).
  expirationMinutes: z.number().finite().optional(),
})

export type ShareRequest = z.infer<typeof shareRequestSchema>
