import { z } from 'zod'

export const createBookingBody = z.object({
  camperEmail: z.string().email(),
  campsiteName: z.string().min(1),
  checkIn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  checkOut: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  guests: z.number().int().positive(),
  contactPhone: z.string().min(1).optional(),
})
