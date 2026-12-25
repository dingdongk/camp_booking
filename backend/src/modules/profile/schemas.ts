import { z } from 'zod'
import { AVATAR_MAX_BYTES } from './avatar.js'

export const ownerProfileBody = z.object({
  fullName: z.string().min(1),
  phone: z.string().optional(),
  businessName: z.string().min(1),
  businessAddress: z.string().optional(),
  taxCode: z.string().optional(),
  about: z.string().optional(),
  notifications: z.array(z.string()).default([]),
  logo: z.object({ data: z.string().min(1) }).optional(),
})

export const camperAvatarBody = z.strictObject({
  data: z.base64().min(1).max(Math.ceil(AVATAR_MAX_BYTES / 3) * 4),
})

export const camperProfileBody = z.strictObject({
  name: z.string().trim().min(1).max(150),
  dob: z.union([z.literal(''), z.iso.date()]),
  phone: z.string().trim().max(30),
  city: z.string().trim().max(120),
  bio: z.string().trim().max(2000),
})

export const camperPreferencesBody = z.strictObject({
  notifications: z.array(z.enum([
    'Booking status changes',
    'Owner messages',
    'Review reminders',
    'New campsites near me',
    'Platform announcements',
  ])).max(5).transform((values) => [...new Set(values)]),
})

export const changePasswordBody = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8),
})
