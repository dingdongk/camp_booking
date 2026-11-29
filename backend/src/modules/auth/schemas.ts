import { z } from 'zod'

export const loginBody = z.object({
  email: z.string().email(),
  password: z.string().min(1),
})

export const registerBody = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  fullName: z.string().min(1),
  role: z.enum(['camper', 'owner']),
})

export const forgotPasswordBody = z.object({
  email: z.string().email(),
})

export const resetPasswordBody = z.object({
  newPassword: z.string().min(8),
})
