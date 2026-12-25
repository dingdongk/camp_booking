import { pool } from '../../db/pool.js'
import { withTransaction } from '../../db/tx.js'
import { httpError } from '../../utils/errors.js'
import type { AdminReport, AdminReportAction } from './reports.schemas.js'

type ReportRow = Omit<AdminReport, 'date'> & { date: Date }
type NotifiableReport = { reporter_id: string; ref: string; status: AdminReport['status'] }

export async function listAdminReports(): Promise<AdminReport[]> {
  const { rows } = await pool.query<ReportRow>(`
    select r.id, r.ref, r.campsite_id as "siteId", c.name as "siteName", c.listing_status as listing,
           o.full_name as owner, p.full_name as reporter, p.email as "reporterEmail",
           r.category, r.created_at as date, r.status, r.evidence_path as "evidencePath",
           r.body as text, r.admin_reply as reply
      from reports r
      join campsites c on c.id = r.campsite_id
      join profiles o on o.id = c.owner_id
      join profiles p on p.id = r.reporter_id
     order by r.created_at desc, r.id desc
  `)
  return rows.map((row) => ({ ...row, date: row.date.toISOString() }))
}

const DECISIONS = {
  resolve: { status: 'resolved', title: 'Report resolved' },
  reject: { status: 'rejected', title: 'Report rejected' },
  request_info: { status: 'info_requested', title: 'More information requested about your report' },
} as const

export async function handleAdminReport(adminId: string, id: string, input: AdminReportAction) {
  await withTransaction(async (client) => {
    let title: string
    let body: string
    let report: NotifiableReport
    if (input.action === 'hide') {
      const { rowCount } = await client.query(`
        update campsites set listing_status = 'hidden'
         where id = (select campsite_id from reports where id = $1) and listing_status = 'listed'
      `, [id])
      const { rows: [current] } = await client.query<NotifiableReport>(
        'select reporter_id, ref, status from reports where id = $1 for update', [id],
      )
      if (!current) throw httpError(404, 'not_found', 'Report not found.')
      if (current.status === 'withdrawn') throw httpError(409, 'report_changed', 'This report has been withdrawn.')
      if (!rowCount) throw httpError(409, 'listing_not_public', 'This campsite listing is no longer public.')
      report = current
      title = 'Reported campsite listing hidden'
      body = `The campsite associated with report ${report.ref} was hidden from public discovery.`
    } else {
      const decision = DECISIONS[input.action]
      const { rows: [updated] } = await client.query<NotifiableReport>(`
        update reports set status = $2, admin_reply = $3, handled_by = $4
         where id = $1 and status = $5
         returning reporter_id, ref, status
      `, [id, decision.status, input.note || null, adminId, input.expectedStatus])
      if (!updated) {
        const { rowCount } = await client.query('select 1 from reports where id = $1', [id])
        if (!rowCount) throw httpError(404, 'not_found', 'Report not found.')
        throw httpError(409, 'report_changed', 'This report has already changed. Refresh and try again.')
      }
      report = updated
      title = decision.title
      body = [`Report ${report.ref}.`, input.note].filter(Boolean).join(' ')
    }

    await client.query(`
      insert into notifications (user_id, type, title, body, link)
      select id, $2, $3, $4, case when role = 'camper' then '/me/reports' end
        from profiles where id = $1
    `, [report.reporter_id, input.action === 'hide' ? 'report_listing_hidden' : 'report_status', title, body])
  })
}
