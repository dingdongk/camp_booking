import { AdminDetailDialog } from '../../components/ui/AdminDetailDialog'
import { useState } from 'react'
import { useLoaderData, useRevalidator, type LoaderFunctionArgs } from 'react-router-dom'
import { handleAdminReport, listReports, type AdminReport, type AdminReportAction } from '../../api/admin'
import { ApiError } from '../../api/client'
import { requireRole } from '../../auth/guard'
import { useFeedback } from '../../components/ui/Feedback'
import { PrivateDocumentPreview } from '../../components/ui/PrivateDocumentPreview'
import { fmtDate } from '../../utils/format'

export async function loader(args: LoaderFunctionArgs) {
  await requireRole('admin')(args)
  return { reports: await listReports() }
}

const TABS = [['all', 'All reports'], ['pending', 'New'], ['info_requested', 'Awaiting information'], ['resolved', 'Resolved'], ['rejected', 'Rejected'], ['withdrawn', 'Withdrawn']] as const
const STATUS: Record<AdminReport['status'], [string, string]> = {
  pending: ['bg wa', 'New'], info_requested: ['bg in', 'Awaiting information'], resolved: ['bg ok', 'Resolved'], rejected: ['bg er', 'Rejected'], withdrawn: ['bg mu', 'Withdrawn'],
}
const CATEGORY: Record<AdminReport['category'], string> = {
  inactive: 'Inactive campsite', overcrowding: 'Overcrowding', inaccurate_info: 'Inaccurate information', other: 'Other',
}
const OUTCOME = { resolve: 'resolved', reject: 'rejected', request_info: 'info_requested' } as const
const ACTION_LABEL = { resolve: 'Resolve report', request_info: 'Request further information', reject: 'Reject report' }

export default function ReportsPage() {
  const { reports } = useLoaderData<typeof loader>()
  const { toast } = useFeedback()
  const revalidator = useRevalidator()
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('all')
  const [cat, setCat] = useState('all')
  const [selId, setSelId] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const list = reports.filter((r) => (cat === 'all' || r.category === cat) && (tab === 'all' || r.status === tab))
  const [pendingDecision, setPendingDecision] = useState<{
    action: AdminReportAction
    title: string
    body: string
    label: string
    danger: boolean
  } | null>(null)
  const sel = reports.find((r) => r.id === selId)
  const canReview = sel?.status === 'pending' || sel?.status === 'info_requested'
  const open = reports.filter((r) => r.status === 'pending' || r.status === 'info_requested').length

  function clearDraft() {
    setPendingDecision(null)
    setNote('')
    setError('')
  }

  async function save(report: AdminReport, decision: AdminReportAction) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await handleAdminReport(report.id, decision)
      if (decision.action !== 'hide') {
        setNote('')
        if (tab !== 'all') setTab(OUTCOME[decision.action])
      }
      await revalidator.revalidate()
      setSelId(null)
      toast(decision.action === 'hide' ? 'Campsite hidden.' : 'Report updated.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update this report.')
      if (err instanceof ApiError && err.status === 409) {
        setNote('')
        await revalidator.revalidate()
      }
    } finally {
      setBusy(false)
    }
  }

  function confirmDecision(report: AdminReport, action: keyof typeof OUTCOME) {
    if (report.status !== 'pending' && report.status !== 'info_requested') return
    const reply = note.trim()
    if (action !== 'resolve' && !reply) {
      setError('Enter an administrator note for the reporter.')
      return
    }
    if (action === 'request_info' && report.status !== 'pending') return
    const decision: AdminReportAction = action === 'request_info'
      ? { action, expectedStatus: 'pending', note: reply }
      : { action, expectedStatus: report.status, note: reply }
    const label = ACTION_LABEL[action]
    setError('')
    setPendingDecision({
      action: decision, title: `${label}?`, body: 'A notification will be recorded for the reporter.',
      label, danger: action === 'reject',
    })
  }

  function confirmHide(report: AdminReport) {
    setError('')
    setPendingDecision({
      action: { action: 'hide' }, title: `Hide ${report.siteName}?`,
      body: 'The listing will be removed from public discovery. The report will keep its current status.',
      label: 'Hide listing', danger: true,
    })
  }

  return (
    <div className="wrap">
      <div className="sec">
        <div><h1 style={{ fontSize: 27 }}>Reports &amp; complaints</h1><p className="mut" style={{ marginTop: 6 }}>{open} open · {reports.length} reports in total</p></div>
        <div className="fld" style={{ flex: '0 0 210px', marginLeft: 'auto' }}>
          <select className="inp" aria-label="Report category" value={cat} disabled={busy} onChange={(e) => { setCat(e.target.value); clearDraft() }}>
            <option value="all">All categories</option>
            {Object.entries(CATEGORY).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
      </div>
      <div className="tabs">
        {TABS.map(([key, label]) => <button key={key} className={tab === key ? 'on' : ''} disabled={busy} onClick={() => { setTab(key); clearDraft() }}>{label} ({reports.filter((r) => key === 'all' || r.status === key).length})</button>)}
      </div>
      <section className="card admin-directory-results admin-report-results" aria-label="Reports">
        {list.length === 0 ? (
          <div className="empty"><h3>No reports match these filters</h3></div>
        ) : (
          <div className="admin-directory-table-scroll">
            <table className="tbl admin-directory-table">
              <thead><tr><th scope="col">Campsite</th><th scope="col">Category</th><th scope="col">Submitted</th><th scope="col">Reporter</th><th scope="col">Status</th><th scope="col">Actions</th></tr></thead>
              <tbody>{list.map((report) => (
                <tr key={report.id}>
                  <td><strong>{report.siteName}</strong><div className="mut">{report.ref}</div></td>
                  <td>{CATEGORY[report.category]}</td>
                  <td>{fmtDate(report.date)}</td>
                  <td>{report.reporter}</td>
                  <td><span className={STATUS[report.status][0]}>{STATUS[report.status][1]}</span></td>
                  <td><button className="btn s" aria-haspopup="dialog" onClick={() => { clearDraft(); setSelId(report.id) }}>Review details</button></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </section>
      {sel && (
        <AdminDetailDialog label="Report details" title={sel.siteName} subtitle={sel.ref} busy={busy} onClose={() => setSelId(null)}>
          {error && <p className="ermsg admin-detail-error" role="alert">{error}</p>}
          <section className="admin-detail-section" aria-label="Report information">
            <dl className="admin-detail-meta">
              <div><dt>Category</dt><dd>{CATEGORY[sel.category]}</dd></div>
              <div><dt>Status</dt><dd><span className={STATUS[sel.status][0]}>{STATUS[sel.status][1]}</span></dd></div>
              <div><dt>Reporter</dt><dd>{sel.reporter} · {sel.reporterEmail}</dd></div>
              <div><dt>Submitted</dt><dd>{fmtDate(sel.date)}</dd></div>
              <div><dt>Owner</dt><dd>{sel.owner}</dd></div>
            </dl>
          </section>
          <section className="admin-detail-section">
            <h4>Description</h4>
            <p className="admin-detail-text">{sel.text}</p>
          </section>
          {sel.evidencePath && (
            <section className="admin-detail-section">
              <h4>Submitted evidence</h4>
              <div className="verification-file-preview">
                <PrivateDocumentPreview bucket="report-evidence" key={sel.evidencePath} path={sel.evidencePath} name={sel.evidencePath.split('/').at(-1) || 'Evidence'} />
              </div>
            </section>
          )}
          <footer className="admin-detail-section admin-detail-footer">
            {pendingDecision ? (
              <>
                <h4>{pendingDecision.title}</h4>
                <p className="mut">{pendingDecision.body}</p>
                <div className="row admin-detail-actions">
                  <button className="btn s" onClick={() => setPendingDecision(null)}>Cancel</button>
                  <button className={pendingDecision.danger ? 'btn d s' : 'btn p s'} onClick={() => {
                    setPendingDecision(null)
                    void save(sel, pendingDecision.action)
                  }}>{pendingDecision.label}</button>
                </div>
              </>
            ) : (
              <>
                <h4>Report decision</h4>
                {sel.reply && <p className="mut"><b>Last administrator note</b><br />{sel.reply}</p>}
                {canReview && <label className="fld"><span className="lbl">Administrator note</span>
                  <textarea className="inp" rows={3} maxLength={2000} placeholder="Required when rejecting or requesting information." value={note} disabled={busy} onChange={(e) => setNote(e.target.value)} />
                </label>}
                <div className="row admin-detail-actions">
                  {canReview && <>
                    <button className="btn p s" disabled={busy} onClick={() => confirmDecision(sel, 'resolve')}>Resolve report</button>
                    {sel.status === 'pending' && <button className="btn s" disabled={busy} onClick={() => confirmDecision(sel, 'request_info')}>Request further information</button>}
                    <button className="btn d s" disabled={busy} onClick={() => confirmDecision(sel, 'reject')}>Reject report</button>
                  </>}
                  {sel.status === 'withdrawn'
                    ? <p className="mut">The camper withdrew this report.</p>
                    : sel.listing === 'listed'
                      ? <button className="btn s" disabled={busy} onClick={() => confirmHide(sel)}>Hide the campsite listing</button>
                      : <p className="mut">The campsite listing is {sel.listing}.</p>}
                </div>
              </>
            )}
          </footer>
        </AdminDetailDialog>
      )}
    </div>
  )
}
