import { z } from 'zod'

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

export const changePasswordBody = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8),
})
