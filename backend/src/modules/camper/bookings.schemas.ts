import { z } from 'zod'

export const bookingIdParams = z.object({
  id: z.string().uuid(),
})

export const createBookingBody = z.object({
  campsiteId: z.string().uuid(),
  checkIn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  checkOut: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  guests: z.number().int().positive(),
  contactName: z.string().trim().min(1).max(200),
  contactPhone: z.string().trim().min(1).max(30),
  contactEmail: z.string().trim().email().max(254),
  arrivalWindow: z.enum([
    'Before 14:00',
    '14:00 - 17:00',
    '17:00 - 20:00',
    'After 20:00',
  ]),
  gear: z.enum([
    'I bring my own tent',
    'I need to rent a tent',
    'Campervan / car',
  ]),
  note: z.string().max(2000).optional(),
})
