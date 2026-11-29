import { z } from 'zod'

export const bookingIdParams = z.object({ id: z.string().uuid() })

export const bookingListQuery = z.object({
  status: z.enum(['pending', 'confirmed', 'rejected', 'cancelled', 'arrived', 'checked_in', 'completed']).optional(),
  siteId: z.string().uuid().optional(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
})

export const reasonBody = z.object({ reason: z.string().min(1) })

export const checkinQuery = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
})
