import { z } from 'zod'

const status = z.enum(['visible', 'hidden'])

export const adminReviewParams = z.object({ id: z.uuid() })
export const adminReviewAction = z.strictObject({
  action: z.enum(['hide', 'restore', 'dismiss_flag']),
  version: z.iso.datetime(),
  note: z.string().trim().min(1).max(2000).optional(),
})

export const adminReviewsView = z.array(z.object({
  id: z.uuid(),
  siteName: z.string(),
  prov: z.string(),
  author: z.string(),
  email: z.string(),
  bookingRef: z.string(),
  verifiedBooking: z.boolean(),
  rating: z.number(),
  clean: z.number(),
  infra: z.number(),
  date: z.iso.datetime(),
  status,
  flagged: z.boolean(),
  flagReason: z.string().nullable(),
  moderationNote: z.string().nullable(),
  text: z.string(),
  version: z.iso.datetime(),
}))

export type AdminReview = z.infer<typeof adminReviewsView>[number]
export type AdminReviewAction = z.infer<typeof adminReviewAction>
