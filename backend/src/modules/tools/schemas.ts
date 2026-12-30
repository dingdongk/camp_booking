import { z } from 'zod'

const CATEGORIES = ['forest_mountain', 'beachfront', 'lakeside', 'glamping', 'family_friendly'] as const

export const searchCampsitesQuery = z.object({
  province: z.string().min(1).optional(),
  category: z.enum(CATEGORIES).optional(),
  guests: z.string().regex(/^\d+$/).optional(),
  maxPriceVnd: z.string().regex(/^\d+$/).optional(),
  services: z.string().min(1).optional(),
  verifiedOnly: z.enum(['true', 'false']).optional(),
  description: z.string().min(1).optional(),
})

export const campsiteIdParams = z.object({ id: z.string().uuid() })

export const availabilityQuery = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
})

export const resolveChunksBody = z.object({
  ids: z.array(z.string().uuid()).min(1).max(50),
})

const NUMERIC_FIELDS = ['base_price_vnd', 'max_capacity', 'area_ha', 'avg_rating', 'review_count'] as const
const NUMERIC_OPS = ['eq', 'lt', 'lte', 'gt', 'gte'] as const

const numericCondition = z.union([
  z.object({ field: z.enum(NUMERIC_FIELDS), op: z.enum(NUMERIC_OPS), value: z.number() }),
  z
    .object({ field: z.enum(NUMERIC_FIELDS), op: z.literal('between'), min: z.number(), max: z.number() })
    .refine((c) => c.min <= c.max, { message: 'min must be <= max', path: ['min'] }),
])

const placeCondition = z.union([
  z.object({ field: z.enum(['province', 'district']), op: z.literal('eq'), value: z.string().min(1) }),
  z.object({ field: z.enum(['province', 'district']), op: z.literal('in'), values: z.array(z.string().min(1)).min(1).max(20) }),
])

const categoryCondition = z.union([
  z.object({ field: z.literal('category'), op: z.literal('eq'), value: z.enum(CATEGORIES) }),
  z.object({ field: z.literal('category'), op: z.literal('in'), values: z.array(z.enum(CATEGORIES)).min(1).max(20) }),
])

const arrayCondition = z.object({
  field: z.enum(['facilities', 'accessibility']),
  op: z.enum(['contains_all', 'contains_any', 'contains_none']),
  values: z.array(z.string().min(1)).min(1).max(20),
})

const booleanCondition = z.object({ field: z.literal('is_verified'), op: z.literal('eq'), value: z.boolean() })

export const conditionSchema = z.union([numericCondition, placeCondition, categoryCondition, arrayCondition, booleanCondition])
export type Condition = z.infer<typeof conditionSchema>

export const searchCandidatesBody = z.object({
  lexicalTerms: z.array(z.string().trim().min(1).max(80)).max(12).optional(),
  conditions: z.array(conditionSchema).max(20).optional(),
})

export const hydrateBody = z.object({
  campsiteIds: z.array(z.string().uuid()).min(1).max(100),
  conditions: z.array(conditionSchema).max(20).optional(),
})
