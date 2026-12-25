import { z } from 'zod'

export const reportIdParams = z.object({ id: z.uuid() })

export const createReportBody = z.object({
  campsiteId: z.string().uuid(),
  category: z.enum(['inactive', 'overcrowding', 'inaccurate_info', 'other']),
  body: z.string().trim().min(10).max(4000),
  evidence: z
    .object({
      fileName: z.string().min(1),
      data: z.string().min(1),
    })
    .optional(),
})
