import { randomUUID } from 'node:crypto'
import { pool } from '../../db/pool.js'
import { asUser } from '../../db/tx.js'
import * as storage from '../../db/storage.js'
import { httpError } from '../../utils/errors.js'
import { sniffMime } from '../uploads/sniff.js'

const BUCKET = 'report-evidence'
const MAX_BYTES = 10 * 1024 * 1024
const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' }

const CATEGORY_LABEL: Record<string, string> = {
  inactive: 'Inactive campsite',
  overcrowding: 'Overcrowding',
  inaccurate_info: 'Inaccurate information',
  other: 'Other',
}

const STATUS_MAP: Record<string, 'pending' | 'info' | 'resolved' | 'rejected'> = {
  pending: 'pending',
  info_requested: 'info',
  resolved: 'resolved',
  rejected: 'rejected',
}

type ReportRow = {
  id: string
  ref: string
  campsite_id: string
  category: string
  body: string
  evidence_path: string | null
  status: string
  admin_reply: string | null
  created_at: Date
  site_name: string
}

type CreateReportInput = {
  campsiteId: string
  category: string
  body: string
  evidence?: { fileName: string; data: string }
}

export async function listMyReports(camperId: string) {
  const { rows } = await asUser(camperId, (client) =>
    client.query<ReportRow>(
      `select r.id, r.ref, r.campsite_id, r.category, r.body, r.evidence_path, r.status, r.admin_reply,
              r.created_at, c.name as site_name
         from reports r
         join campsites c on c.id = r.campsite_id
        where r.reporter_id = $1
        order by r.created_at desc`,
      [camperId],
    ),
  )

  return rows.map((r) => ({
    id: r.id,
    ref: r.ref,
    siteId: r.campsite_id,
    siteName: r.site_name,
    userId: camperId,
    cat: CATEGORY_LABEL[r.category] ?? r.category,
    date: r.created_at.toISOString(),
    status: STATUS_MAP[r.status] ?? 'pending',
    file: r.evidence_path ? r.evidence_path.split('/').pop()! : 'None',
    text: r.body,
    reply: r.admin_reply ?? '',
  }))
}

export async function createReport(camperId: string, input: CreateReportInput) {
  const { rows: pendingRows } = await pool.query(
    "select 1 from reports where campsite_id = $1 and reporter_id = $2 and status = 'pending'",
    [input.campsiteId, camperId],
  )
  if (pendingRows[0]) throw httpError(409, 'report_pending', 'You already have a report pending for this campsite.')

  let evidencePath: string | null = null

  try {
    if (input.evidence) {
      const bytes = Buffer.from(input.evidence.data, 'base64')
      if (bytes.length > MAX_BYTES) throw httpError(400, 'file_too_large', `${input.evidence.fileName} is larger than the 10 MB limit.`)
      const mime = sniffMime(bytes)
      if (!mime || !EXT[mime]) {
        throw httpError(400, 'invalid_file_type', `${input.evidence.fileName} is not a supported file type (PDF, JPEG, PNG or WebP).`)
      }
      evidencePath = `${camperId}/${randomUUID()}.${EXT[mime]}`
      await storage.putFile(BUCKET, evidencePath, bytes, mime)
    }

    const { rows } = await asUser(camperId, (client) =>
      client.query<{ id: string }>(
        `insert into reports (campsite_id, reporter_id, category, body, evidence_path)
         values ($1, $2, $3, $4, $5)
         returning id`,
        [input.campsiteId, camperId, input.category, input.body, evidencePath],
      ),
    )
    return { id: rows[0]!.id }
  } catch (err) {
    if (evidencePath) await storage.removeFile(BUCKET, evidencePath).catch(() => {})
    throw err
  }
}
