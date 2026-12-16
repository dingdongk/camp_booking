import { z } from 'zod'

export const reviewIdParams = z.object({
  id: z.string().uuid(),
})

export const createReviewBody = z.object({
  bookingId: z.string().uuid(),
  rating: z.number().int().min(1).max(5),
  cleanliness: z.number().int().min(1).max(5),
  infrastructure: z.number().int().min(1).max(5),
  body: z.string().trim().min(10).max(4000),
})

export const updateReviewBody = z.object({
  rating: z.number().int().min(1).max(5),
  cleanliness: z.number().int().min(1).max(5),
  infrastructure: z.number().int().min(1).max(5),
  body: z.string().trim().min(10).max(4000),
})
