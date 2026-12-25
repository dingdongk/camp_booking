import { useEffect, useRef, useState } from 'react'
import { useLoaderData, useRevalidator, type LoaderFunctionArgs } from 'react-router-dom'
import { listVerificationRequests, reviewVerification, type ReviewVerification } from '../../api/admin'
import { ApiError } from '../../api/client'
import { PopupClose } from '../../components/ui/PopupClose'
import { PrivateDocumentPreview } from '../../components/ui/PrivateDocumentPreview'
import { requireRole } from '../../auth/guard'
import { useFeedback } from '../../components/ui/Feedback'
import { fmtDate } from '../../utils/format'
import { VER } from '../../utils/labels'

export async function loader(args: LoaderFunctionArgs) {
  await requireRole('admin')(args)
  return { requests: await listVerificationRequests() }
}

const TABS = [['all', 'All requests'], ['pending', 'Pending'], ['approved', 'Approved'], ['rejected', 'Rejected']] as const
const stCls = (s: string) => (s === 'approved' ? 'bg ok' : s === 'pending' ? 'bg wa' : 'bg er')

export default function AdminVerificationPage() {
  const { requests } = useLoaderData<typeof loader>()
  const { toast } = useFeedback()
  const revalidator = useRevalidator()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('all')
  const [selId, setSelId] = useState<string | null>(null)
  const [docIdx, setDocIdx] = useState(0)
  const [showPreview, setShowPreview] = useState(false)
  const detailDialog = useRef<HTMLDialogElement>(null)
  const [reason, setReason] = useState('')
  const list = requests.filter((v) => tab === 'all' || v.status === tab)
  const sel = requests.find((v) => v.id === selId)
  const doc = sel?.docs[docIdx]

  const selectRequest = (id: string) => {
    setSelId(id)
    setDocIdx(0)
    setShowPreview(false)
    setReason('')
    setError('')
  }

  const hasSelection = Boolean(sel)

  useEffect(() => {
    const dialog = detailDialog.current
    if (hasSelection && dialog && !dialog.open) dialog.showModal()
    if (!hasSelection && dialog?.open) dialog.close()
  }, [hasSelection])

  async function saveDecision(id: string, decision: ReviewVerification) {
    if (busy) return
    setError('')
    setBusy(true)
    try {
      await reviewVerification(id, decision)
      setReason('')
      toast(decision.status === 'pending' ? 'Request returned to Pending.' : `Request ${decision.status}.`)
      await revalidator.revalidate()
      if (tab !== 'all') setTab(decision.status)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save this decision.')
      if (err instanceof ApiError && err.status === 409) await revalidator.revalidate()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="wrap">
      <div className="sec">
        <div><h1 style={{ fontSize: 27 }}>Campsite verification</h1>
          <p className="mut" style={{ marginTop: 6 }}>{requests.filter((v) => v.status === 'pending').length} requests pending · {requests.filter((v) => v.status === 'approved').length} approved in total</p></div>
      </div>
      <div className="tabs">
        {TABS.map(([key, label]) => <button key={key} className={tab === key ? 'on' : ''} disabled={busy} onClick={() => setTab(key)}>{label} ({requests.filter((v) => key === 'all' || v.status === key).length})</button>)}
      </div>
      <section className="card admin-directory-results verification-results" aria-label="Verification requests">
        {list.length === 0 ? (
          <div className="empty"><h3>Queue is clear</h3><p className="mut">No verification requests in this tab.</p></div>
        ) : (
          <div className="admin-directory-table-scroll">
            <table className="tbl admin-directory-table verification-table">
              <thead>
                <tr>
                  <th scope="col">Campsite</th>
                  <th scope="col">Owner</th>
                  <th scope="col">Submitted</th>
                  <th scope="col">Documents</th>
                  <th scope="col">Status</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {list.map((request) => (
                  <tr key={request.id}>
                    <td><strong>{request.siteName}</strong><div className="mut">{request.prov}</div></td>
                    <td>{request.ownerName}</td>
                    <td><time dateTime={request.date}>{fmtDate(request.date, true)}</time></td>
                    <td>{request.docs.length} {request.docs.length === 1 ? 'file' : 'files'}</td>
                    <td><span className={stCls(request.status)}>{VER[request.status][1]}</span></td>
                    <td>
                      <button type="button" className="btn s" disabled={busy} aria-haspopup="dialog"
                        aria-label={`View request for ${request.siteName}`} onClick={() => selectRequest(request.id)}>
                        View request
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <dialog ref={detailDialog} className="card admin-detail-dialog" aria-labelledby="document-review-title"
        onCancel={(event) => { if (busy) event.preventDefault() }}
        onClose={() => setSelId(null)}>
        <header className="admin-detail-header">
          <div className="admin-detail-title">
            <div>
              <p className="mut">Verification request</p>
              <h2 id="document-review-title">{sel?.siteName}</h2>
              <p className="mut">{sel?.prov}</p>
            </div>
            <PopupClose label="Close verification request" disabled={busy} onClick={() => detailDialog.current?.close()} />
          </div>
        </header>
        {error && <p className="ermsg admin-detail-error" role="alert">{error}</p>}
        {sel ? (
          <>
            <section className="admin-detail-section" aria-label="Request details">
              <dl className="admin-detail-meta">
                <div><dt>Owner</dt><dd>{sel.ownerName}</dd></div>
                <div><dt>Submitted</dt><dd><time dateTime={sel.date}>{fmtDate(sel.date, true)}</time></dd></div>
                <div><dt>Contact email</dt><dd>{sel.ownerEmail}</dd></div>
                <div><dt>Status</dt><dd><span className={stCls(sel.status)}>{VER[sel.status][1]}</span></dd></div>
              </dl>
              {sel.note && <div className="verification-owner-note"><strong>Owner note</strong><p>{sel.note}</p></div>}
            </section>
            <section className="admin-detail-section" aria-label="Submitted documents">
              <div className="verification-section-heading">
                <h4>Submitted documents</h4><span className="mut">{sel.docs.length} {sel.docs.length === 1 ? 'file' : 'files'}</span>
              </div>
              {sel.docs.length > 0 ? (
                <>
                  <div className="verification-file-list">
                    {sel.docs.map((file, index) => (
                      <button type="button" key={file.storagePath} className="verification-file"
                        aria-expanded={showPreview && index === docIdx}
                        aria-controls={showPreview && index === docIdx ? 'verification-file-preview' : undefined}
                        onClick={() => {
                          if (index === docIdx && showPreview) setShowPreview(false)
                          else { setDocIdx(index); setShowPreview(true) }
                        }}>
                        <span className="verification-file-format">{file.ext}</span>
                        <span className="verification-file-info"><strong>{file.name}</strong><small>{file.meta}</small></span>
                        <span className="verification-file-action">{showPreview && index === docIdx ? 'Close' : 'Preview'}</span>
                      </button>
                    ))}
                  </div>
                  {doc && showPreview && (
                    <div className="verification-file-preview" id="verification-file-preview">
                      <PrivateDocumentPreview autoLoad bucket="verification-docs" key={doc.storagePath} name={doc.name} path={doc.storagePath} />
                    </div>
                  )}
                </>
              ) : <p className="mut">No documents attached.</p>}
            </section>
            <footer className="admin-detail-section admin-detail-footer">
              <h4>Review decision</h4>
              {!sel.canReview ? (
                <p className="mut">A newer request exists for this campsite.</p>
              ) : sel.status === 'pending' ? (
                <>
                  <label className="fld">
                    <span className="lbl">Rejection reason</span>
                    <textarea className="inp" rows={3} placeholder="Explain what the owner needs to update before resubmitting."
                      value={reason} maxLength={2000} disabled={busy} onChange={(e) => setReason(e.target.value)} />
                  </label>
                  <div className="row verification-decision-buttons">
                    <button className="btn p s" disabled={busy} onClick={() => void saveDecision(sel.id, { status: 'approved', expectedStatus: 'pending' })}>Approve</button>
                    <button className="btn d s" disabled={busy || !reason.trim()} onClick={() => void saveDecision(sel.id, { status: 'rejected', expectedStatus: 'pending', reason: reason.trim() })}>Reject</button>
                  </div>
                </>
              ) : (
                <>
                  {sel.status === 'rejected' && sel.reason && <p className="ermsg">{sel.reason}</p>}
                  <button className="btn s" disabled={busy} onClick={() => void saveDecision(sel.id, { status: 'pending', expectedStatus: sel.status === 'approved' ? 'approved' : 'rejected' })}>Return to pending</button>
                </>
              )}
            </footer>
          </>
        ) : null}
      </dialog>
    </div>
  )
}
