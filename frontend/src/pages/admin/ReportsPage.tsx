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

const TABS = [['pending', 'New'], ['info_requested', 'Awaiting information'], ['resolved', 'Resolved'], ['rejected', 'Rejected'], ['all', 'All']] as const
const STATUS: Record<AdminReport['status'], [string, string]> = {
  pending: ['bg wa', 'New'], info_requested: ['bg in', 'Awaiting information'], resolved: ['bg ok', 'Resolved'], rejected: ['bg er', 'Rejected'],
}
const CATEGORY: Record<AdminReport['category'], string> = {
  inactive: 'Inactive campsite', overcrowding: 'Overcrowding', inaccurate_info: 'Inaccurate information', other: 'Other',
}
const OUTCOME = { resolve: 'resolved', reject: 'rejected', request_info: 'info_requested' } as const
const ACTION_LABEL = { resolve: 'Resolve report', request_info: 'Request further information', reject: 'Reject report' }

export default function ReportsPage() {
  const { reports } = useLoaderData<typeof loader>()
  const { confirm, toast } = useFeedback()
  const revalidator = useRevalidator()
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('pending')
  const [cat, setCat] = useState('all')
  const [selId, setSelId] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const list = reports.filter((r) => (cat === 'all' || r.category === cat) && (tab === 'all' || r.status === tab))
  const sel = list.find((r) => r.id === selId) ?? list[0]
  const canReview = sel?.status === 'pending' || sel?.status === 'info_requested'
  const open = reports.filter((r) => r.status === 'pending' || r.status === 'info_requested').length

  function clearDraft() {
    setNote('')
    setError('')
  }

  async function save(report: AdminReport, decision: AdminReportAction) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await handleAdminReport(report.id, decision)
      setSelId(report.id)
      if (decision.action !== 'hide') {
        setNote('')
        if (tab !== 'all') setTab(OUTCOME[decision.action])
      }
      await revalidator.revalidate()
      toast(decision.action === 'hide' ? 'Campsite hidden.' : 'Report updated.', 10_000)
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
    confirm({
      title: `${label}?`, body: 'A notification will be recorded for the reporter.', ok: label,
      danger: action === 'reject', onConfirm: () => void save(report, decision),
    })
  }

  function confirmHide(report: AdminReport) {
    confirm({
      title: `Hide ${report.siteName}?`,
      body: 'The listing will be removed from public discovery. The report will keep its current status.',
      ok: 'Hide listing', danger: true, onConfirm: () => void save(report, { action: 'hide' }),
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
      <div className="body" style={{ gap: 22, alignItems: 'flex-start' }}>
        <div className="main" style={{ flex: '999 1 420px' }}>
          <div className="col" style={{ gap: 14 }}>
            {list.map((r) => (
              <article key={r.id} className="card pad24">
                <div className="sec" style={{ marginBottom: 8 }}>
                  <div className="row" style={{ gap: 9 }}><span className="bg in">{CATEGORY[r.category]}</span><b>{r.siteName}</b></div>
                  <span className={STATUS[r.status][0]}>{STATUS[r.status][1]}</span>
                </div>
                <p className="mut">Reported by {r.reporter} · {fmtDate(r.date)} · {r.ref}</p>
                <p style={{ marginTop: 8, overflowWrap: 'anywhere' }}>{r.text}</p>
                <div className="row" style={{ marginTop: 12, gap: 9 }}>
                  <span className="pill">Evidence: {r.evidencePath ? 'Attached' : 'None'}</span>
                  <button className="btn s mla" style={{ marginLeft: 'auto' }} disabled={busy} onClick={() => { setSelId(r.id); clearDraft() }}>Review details</button>
                </div>
              </article>
            ))}
            {list.length === 0 && <div className="card empty"><h3>No reports match these filters</h3></div>}
          </div>
        </div>
        <aside style={{ flex: '0 1 400px', minWidth: 0 }}>
          <div className="card pad24" style={{ overflowWrap: 'anywhere' }}>
            <h3>Report details</h3>
            {error && <p className="ermsg" role="alert">{error}</p>}
            {sel ? (
              <>
                <div className="kv" style={{ marginTop: 14 }}>
                  <span className="k">Reference</span><span><b>{sel.ref}</b></span>
                  <span className="k">Category</span><span>{CATEGORY[sel.category]}</span>
                  <span className="k">Campsite</span><span>{sel.siteName}</span>
                  <span className="k">Owner</span><span>{sel.owner}</span>
                  <span className="k">Reporter</span><span>{sel.reporter} · {sel.reporterEmail}</span>
                  <span className="k">Submitted</span><span>{fmtDate(sel.date)}</span>
                  <span className="k">Status</span><span><span className={STATUS[sel.status][0]}>{STATUS[sel.status][1]}</span></span>
                </div>
                <div className="hr"></div>
                <h4>Description</h4>
                <p style={{ marginTop: 7 }}>{sel.text}</p>
                {sel.evidencePath && <div className="card pad col" style={{ gap: 8, marginTop: 12 }}>
                  <h4>Submitted evidence</h4>
                  <PrivateDocumentPreview bucket="report-evidence" key={sel.evidencePath} path={sel.evidencePath} name={sel.evidencePath.split('/').at(-1) || 'Evidence'} />
                </div>}
                <div className="hr"></div>
                {sel.reply && <p className="mut" style={{ marginBottom: 12 }}><b>Last administrator note:</b> {sel.reply}</p>}
                {canReview && <label className="fld"><span className="lbl">Administrator note</span>
                  <textarea className="inp" maxLength={2000} placeholder="Required when rejecting or requesting information." value={note} disabled={busy} onChange={(e) => setNote(e.target.value)} />
                </label>}
                <div className="col" style={{ gap: 9, marginTop: 12 }}>
                  {canReview && <>
                    <button className="btn p w" disabled={busy} onClick={() => confirmDecision(sel, 'resolve')}>Resolve report</button>
                    {sel.status === 'pending' && <button className="btn w" disabled={busy} onClick={() => confirmDecision(sel, 'request_info')}>Request further information</button>}
                    <button className="btn d w" disabled={busy} onClick={() => confirmDecision(sel, 'reject')}>Reject report</button>
                  </>}
                  {sel.listing === 'listed'
                    ? <button className="btn g w" disabled={busy} onClick={() => confirmHide(sel)}>Hide the campsite listing</button>
                    : <p className="mut">The campsite listing is {sel.listing}.</p>}
                </div>
              </>
            ) : <p className="mut" style={{ marginTop: 10 }}>Select a report to see its evidence and take action.</p>}
          </div>
        </aside>
      </div>
    </div>
  )
}
