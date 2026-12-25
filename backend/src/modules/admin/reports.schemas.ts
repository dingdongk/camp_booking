import { z } from 'zod'

const reportStatus = z.enum(['pending', 'info_requested', 'resolved', 'rejected', 'withdrawn'])
const category = z.enum(['inactive', 'overcrowding', 'inaccurate_info', 'other'])
const listing = z.enum(['draft', 'listed', 'hidden'])
const openStatus = z.enum(['pending', 'info_requested'])
const note = z.string().trim().max(2000)

export const adminReportParams = z.object({ id: z.uuid() })
export const adminReportAction = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('resolve'), expectedStatus: openStatus, note: note.optional() }),
  z.strictObject({ action: z.literal('reject'), expectedStatus: openStatus, note: note.min(1) }),
  z.strictObject({ action: z.literal('request_info'), expectedStatus: z.literal('pending'), note: note.min(1) }),
  z.strictObject({ action: z.literal('hide') }),
])

export const adminReportsView = z.array(z.object({
  id: z.uuid(),
  ref: z.string(),
  siteId: z.uuid(),
  siteName: z.string(),
  listing,
  owner: z.string(),
  reporter: z.string(),
  reporterEmail: z.string(),
  category,
  date: z.iso.datetime(),
  status: reportStatus,
  evidencePath: z.string().nullable(),
  text: z.string(),
  reply: z.string().nullable(),
}))

export type AdminReport = z.infer<typeof adminReportsView>[number]
export type AdminReportAction = z.infer<typeof adminReportAction>
