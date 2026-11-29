import { z } from 'zod'

export const verificationCampsiteParams = z.object({ id: z.string().uuid() })

const documentInput = z.object({
  docType: z.string().min(1),
  referenceNo: z.string().optional(),
  fileName: z.string().min(1),
  data: z.string().min(1),
})

export const submitVerificationBody = z.object({
  documents: z.array(documentInput).min(1).max(10),
  note: z.string().optional(),
})
