import { z } from 'zod'

const status = z.enum(['pending', 'approved', 'rejected'])

export const verificationParams = z.object({ id: z.uuid() })
export const reviewVerificationBody = z.union([
  z.object({ status: z.literal('approved'), expectedStatus: z.literal('pending') }),
  z.object({ status: z.literal('rejected'), expectedStatus: z.literal('pending'), reason: z.string().trim().min(1).max(2000) }),
  z.object({ status: z.literal('pending'), expectedStatus: z.enum(['approved', 'rejected']) }),
])

export const verificationListResponse = z.array(z.object({
  id: z.uuid(),
  siteId: z.uuid(),
  siteName: z.string(),
  prov: z.string(),
  ownerName: z.string(),
  ownerEmail: z.string(),
  date: z.iso.datetime(),
  status,
  reason: z.string(),
  note: z.string(),
  canReview: z.boolean(),
  docs: z.array(z.object({
    name: z.string(),
    ext: z.string(),
    meta: z.string(),
    status,
    storagePath: z.string(),
  })),
}))

export type ReviewVerification = z.infer<typeof reviewVerificationBody>
