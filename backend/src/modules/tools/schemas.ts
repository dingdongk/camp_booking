import { z } from 'zod'

const CATEGORIES = ['forest_mountain', 'beachfront', 'lakeside', 'glamping', 'family_friendly'] as const

export const searchCampsitesQuery = z.object({
  province: z.string().min(1).optional(),
  category: z.enum(CATEGORIES).optional(),
  guests: z.string().regex(/^\d+$/).optional(),
  maxPriceVnd: z.string().regex(/^\d+$/).optional(),
  services: z.string().min(1).optional(), // comma-separated, e.g. "Firewood delivery,Kayak hire"
  verifiedOnly: z.enum(['true', 'false']).optional(),
  description: z.string().min(1).optional(), // free-text, matched against the description column
})

export const campsiteIdParams = z.object({ id: z.string().uuid() })

export const availabilityQuery = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
})
