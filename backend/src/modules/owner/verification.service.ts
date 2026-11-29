import { randomUUID } from 'node:crypto'
import type { z } from 'zod'
import * as storage from '../../db/storage.js'
import { pool } from '../../db/pool.js'
import { asUser } from '../../db/tx.js'
import { httpError } from '../../utils/errors.js'
import { sniffMime } from '../uploads/sniff.js'
import type { submitVerificationBody } from './verification.schemas.js'

type Documents = z.infer<typeof submitVerificationBody>['documents']
type DocStatus = 'pending' | 'approved' | 'rejected'

const BUCKET = 'verification-docs'
const MAX_BYTES = 10 * 1024 * 1024
const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' }
const RECONFIRM_MS = 90 * 24 * 60 * 60 * 1000 // 3 months, same approximation used across the app for this period

type DocRow = {
  doc_type: string
  reference_no: string | null
  file_name: string
  storage_path: string
  size_bytes: number | null
  status: DocStatus
}
type RequestRow = { id: string; status: DocStatus; rejection_reason: string | null; owner_note: string | null; created_at: Date }

function extOf(fileName: string): string {
  return (fileName.split('.').pop() ?? '').toUpperCase()
}

function sizeLabel(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`
}

function toDoc(r: DocRow) {
  return {
    name: r.file_name,
    ext: extOf(r.file_name),
    meta: `${r.doc_type}${r.reference_no ? ` · ${r.reference_no}` : ''} · ${sizeLabel(r.size_bytes ?? 0)}`,
    status: r.status,
    storagePath: r.storage_path,
  }
}

async function assertOwnedCampsite(ownerId: string, campsiteId: string): Promise<{ activeConfirmedAt: Date | null }> {
  const { rows } = await pool.query<{ active_confirmed_at: Date | null }>(
    'select active_confirmed_at from campsites where id = $1 and owner_id = $2',
    [campsiteId, ownerId],
  )
  if (!rows[0]) throw httpError(404, 'not_found', 'Campsite not found.')
  return { activeConfirmedAt: rows[0].active_confirmed_at }
}

export async function getVerification(ownerId: string, campsiteId: string) {
  const { activeConfirmedAt } = await assertOwnedCampsite(ownerId, campsiteId)

  const { rows: reqRows } = await pool.query<RequestRow>(
    `select id, status, rejection_reason, owner_note, created_at from verification_requests
      where campsite_id = $1 order by created_at desc limit 1`,
    [campsiteId],
  )
  const req = reqRows[0]
  if (!req) return { request: null, nextReconfirmation: null }

  const { rows: docRows } = await pool.query<DocRow>(
    `select doc_type, reference_no, file_name, storage_path, size_bytes, status
       from verification_documents where request_id = $1 order by created_at`,
    [req.id],
  )

  const nextReconfirmation =
    req.status === 'approved' && activeConfirmedAt ? new Date(activeConfirmedAt.getTime() + RECONFIRM_MS).toISOString() : null

  return {
    request: {
      id: req.id,
      siteId: campsiteId,
      date: req.created_at.toISOString(),
      status: req.status,
      reason: req.rejection_reason ?? '',
      note: req.owner_note ?? '',
      docs: docRows.map(toDoc),
    },
    nextReconfirmation,
  }
}

// Uploads happen before the transaction (same reasoning as processPhotos in campsites.service.ts):
// by the time a file is in Storage, every document in the batch has already passed validation, and
// anything uploaded is cleaned back up if the insert transaction fails for any reason.
export async function submitVerification(ownerId: string, campsiteId: string, documents: Documents, note?: string): Promise<void> {
  await assertOwnedCampsite(ownerId, campsiteId)

  const { rows: pendingRows } = await pool.query(
    "select 1 from verification_requests where campsite_id = $1 and status = 'pending'",
    [campsiteId],
  )
  if (pendingRows[0]) throw httpError(409, 'verification_pending', 'A verification request is already pending for this campsite.')

  const uploadedPaths: string[] = []
  const resolved: { docType: string; referenceNo: string | null; fileName: string; path: string; mime: string; size: number }[] = []

  try {
    for (const doc of documents) {
      const bytes = Buffer.from(doc.data, 'base64')
      if (bytes.length > MAX_BYTES) throw httpError(400, 'file_too_large', `${doc.fileName} is larger than the 10 MB limit.`)
      const mime = sniffMime(bytes)
      if (!mime || !EXT[mime]) {
        throw httpError(400, 'invalid_file_type', `${doc.fileName} is not a supported file type (PDF, JPEG, PNG or WebP).`)
      }
      const path = `${ownerId}/${randomUUID()}.${EXT[mime]}`
      await storage.putFile(BUCKET, path, bytes, mime)
      uploadedPaths.push(path)
      resolved.push({ docType: doc.docType, referenceNo: doc.referenceNo ?? null, fileName: doc.fileName, path, mime, size: bytes.length })
    }

    await asUser(ownerId, async (client) => {
      const { rows } = await client.query<{ id: string }>(
        'insert into verification_requests (campsite_id, submitted_by, owner_note) values ($1, $2, $3) returning id',
        [campsiteId, ownerId, note ?? null],
      )
      const requestId = rows[0].id
      for (const d of resolved) {
        await client.query(
          `insert into verification_documents (request_id, doc_type, reference_no, file_name, storage_path, mime_type, size_bytes)
           values ($1, $2, $3, $4, $5, $6, $7)`,
          [requestId, d.docType, d.referenceNo, d.fileName, d.path, d.mime, d.size],
        )
      }
    })
  } catch (err) {
    await Promise.all(uploadedPaths.map((p) => storage.removeFile(BUCKET, p).catch(() => {})))
    throw err
  }
}
