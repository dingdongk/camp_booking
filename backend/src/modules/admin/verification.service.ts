import type { z } from 'zod'
import { pool } from '../../db/pool.js'
import { withTransaction } from '../../db/tx.js'
import { httpError } from '../../utils/errors.js'
import type { ReviewVerification, verificationListResponse } from './verification.schemas.js'

type RequestView = z.infer<typeof verificationListResponse>[number]
type RequestRow = Omit<RequestView, 'date'> & { date: Date }

export async function listVerificationRequests(): Promise<RequestView[]> {
  const { rows } = await pool.query<RequestRow>(`
    select r.id, r.campsite_id as "siteId", c.name as "siteName", c.province as prov,
           p.full_name as "ownerName", p.email as "ownerEmail", r.created_at as date, r.status,
           coalesce(r.rejection_reason, '') as reason, coalesce(r.owner_note, '') as note,
           (row_number() over (partition by r.campsite_id order by r.created_at desc, r.id desc) = 1) as "canReview",
           coalesce(d.docs, '[]'::json) as docs
      from verification_requests r
      join campsites c on c.id = r.campsite_id
      join profiles p on p.id = r.submitted_by
      left join lateral (
        select json_agg(json_build_object(
          'name', file_name,
          'ext', upper(coalesce(substring(file_name from '[.]([^.]+)$'), 'FILE')),
          'meta', concat_ws(' · ', doc_type, nullif(reference_no, ''),
                      case when size_bytes is not null then greatest(1, round(size_bytes / 1024.0)) || ' KB' end),
          'status', status,
          'storagePath', storage_path
        ) order by created_at, id) as docs
        from verification_documents where request_id = r.id
      ) d on true
     order by r.created_at desc, r.id desc
  `)
  return rows.map((row) => ({ ...row, date: row.date.toISOString() }))
}

export async function reviewVerification(adminId: string, requestId: string, decision: ReviewVerification): Promise<void> {
  await withTransaction(async (client) => {
    // Serialize decisions for a campsite and wait for any existing FK key-share locks from submissions.
    const { rows: [site] } = await client.query<{ id: string; owner_id: string; name: string }>(`
      select c.id, c.owner_id, c.name from campsites c
      join verification_requests r on r.campsite_id = c.id
      where r.id = $1 for update of c
    `, [requestId])
    if (!site) throw httpError(404, 'not_found', 'Verification request not found.')

    const { rows: [latest] } = await client.query<{ id: string; status: string }>(`
      select id, status from verification_requests
      where campsite_id = $1 order by created_at desc, id desc limit 1
    `, [site.id])
    if (latest?.id !== requestId || latest.status !== decision.expectedStatus) {
      throw httpError(409, 'verification_changed', 'This request has changed or was replaced. Refresh the queue and try again.')
    }

    await client.query(`
      update verification_requests
         set status = $2::document_status, rejection_reason = $3, reviewed_by = $4,
             reviewed_at = case when $2::document_status = 'pending' then null else now() end
       where id = $1
    `, [requestId, decision.status, decision.status === 'rejected' ? decision.reason : null,
      decision.status === 'pending' ? null : adminId])
    await client.query('update verification_documents set status = $2 where request_id = $1', [requestId, decision.status])
    if (decision.status === 'approved') {
      await client.query('update campsites set active_confirmed_at = now() where id = $1', [site.id])
    }
    const title = {
      approved: 'Verification approved',
      rejected: 'Verification rejected',
      pending: 'Verification reopened',
    }[decision.status]
    const body = decision.status === 'approved'
      ? `${site.name} has been verified.`
      : decision.status === 'rejected'
        ? `The verification request for ${site.name} was rejected.\n\nReason: ${decision.reason}`
        : `The verification request for ${site.name} is under review again.`

    await client.query(`
      insert into notifications (user_id, type, title, body, link)
      values ($1, 'verification_decision', $2, $3, $4)
    `, [site.owner_id, title, body, `/owner/verification?site=${site.id}`])
  })
}
