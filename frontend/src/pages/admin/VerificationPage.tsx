import { useRef, useState } from 'react'
import { useLoaderData, useRevalidator, type LoaderFunctionArgs } from 'react-router-dom'
import { listVerificationRequests, reviewVerification, type ReviewVerification } from '../../api/admin'
import { ApiError } from '../../api/client'
import { PrivateDocumentPreview } from '../../components/ui/PrivateDocumentPreview'
import { requireRole } from '../../auth/guard'
import { useFeedback } from '../../components/ui/Feedback'
import { fmtDate } from '../../utils/format'
import { VER } from '../../utils/labels'

export async function loader(args: LoaderFunctionArgs) {
  await requireRole('admin')(args)
  return { requests: await listVerificationRequests() }
}

const TABS = [['pending', 'Pending'], ['approved', 'Approved'], ['rejected', 'Rejected'], ['all', 'All requests']] as const
const stCls = (s: string) => (s === 'approved' ? 'bg ok' : s === 'pending' ? 'bg wa' : 'bg er')

export default function AdminVerificationPage() {
  const { requests } = useLoaderData<typeof loader>()
  const { toast } = useFeedback()
  const revalidator = useRevalidator()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('pending')
  const [selId, setSelId] = useState<string | null>(requests.find((v) => v.status === 'pending')?.id ?? null)
  const [docIdx, setDocIdx] = useState(0)
  const [showPreview, setShowPreview] = useState(false)
  const reviewHeading = useRef<HTMLHeadingElement>(null)
  const [reason, setReason] = useState('')
  const list = requests.filter((v) => tab === 'all' || v.status === tab)
  const sel = list.find((v) => v.id === selId)
  const doc = sel?.docs[docIdx]

  const selectRequest = (id: string) => {
    setSelId(id)
    setDocIdx(0)
    setShowPreview(false)
    setReason('')
    setError('')
  }

  function openDocuments(id: string) {
    selectRequest(id)
    setShowPreview(true)
    reviewHeading.current?.focus({ preventScroll: true })
    reviewHeading.current?.scrollIntoView({ block: 'nearest' })
  }

  async function saveDecision(id: string, decision: ReviewVerification) {
    if (busy) return
    setError('')
    setBusy(true)
    try {
      await reviewVerification(id, decision)
      setSelId(id)
      setDocIdx(0)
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
        {TABS.map(([key, label]) => <button key={key} className={tab === key ? 'on' : ''} disabled={busy} onClick={() => { setTab(key); selectRequest(requests.find((v) => key === 'all' || v.status === key)?.id ?? '') }}>{label} ({requests.filter((v) => key === 'all' || v.status === key).length})</button>)}
      </div>
      <div className="body" style={{ gap: 22, alignItems: 'flex-start' }}>
        <div className="main" style={{ flex: '999 1 420px' }}>
          <div className="col" style={{ gap: 14 }}>
            {list.map((v) => (
              <div key={v.id} className="card pad24">
                <div className="sec" style={{ marginBottom: 8 }}>
                  <div><h4>{v.siteName}</h4><div className="mut" style={{ marginTop: 3 }}>{v.ownerName} · {v.prov} · submitted {fmtDate(v.date, true)}</div></div>
                  <div className="row mla" style={{ marginLeft: 'auto' }}><span className={stCls(v.status)}>{VER[v.status][1]}</span></div>
                </div>
                <div className="row" style={{ gap: 9 }}>
                  {v.docs.map((d) => <span key={d.storagePath} className="pill">{d.ext} · {d.name.replace(/\.[a-z]+$/, '')}</span>)}
                </div>
                <div className="row" style={{ marginTop: 12, gap: 9 }}>
                  <button className="btn s" disabled={busy} onClick={() => openDocuments(v.id)}>Open documents</button>
                  {v.canReview && v.status === 'pending' && (
                    <>
                      <button className="btn p s" disabled={busy} onClick={() => void saveDecision(v.id, { status: 'approved', expectedStatus: 'pending' })}>Approve</button>
                      <button className="btn d s" disabled={busy} onClick={() => { selectRequest(v.id); toast('Enter a rejection reason in the document review panel.') }}>Reject</button>
                    </>
                  )}
                </div>
              </div>
            ))}
            {list.length === 0 && <div className="card empty"><span className="ic">✓</span><h3>Queue is clear</h3><p className="mut">No verification requests in this tab.</p></div>}
          </div>
        </div>
        <aside style={{ flex: '0 0 420px' }}>
          <div className="card pad24">
            <h3 ref={reviewHeading} tabIndex={-1}>Document review</h3>
            {error && <p className="ermsg" role="alert">{error}</p>}
            {sel ? (
              <>
                <div className="kv" style={{ marginTop: 14 }}>
                  <span className="k">Campsite</span><span><b>{sel.siteName}</b></span>
                  <span className="k">Owner</span><span>{sel.ownerName}</span>
                  <span className="k">Contact</span><span>{sel.ownerEmail}</span>
                  <span className="k">Submitted</span><span>{fmtDate(sel.date, true)}</span>
                  <span className="k">Status</span><span><span className={stCls(sel.status)}>{VER[sel.status][1]}</span></span>
                  {sel.note && <><span className="k">Owner note</span><span>{sel.note}</span></>}
                </div>
                <div className="hr"></div>
                <div className="row" style={{ gap: 7 }}>
                  {sel.docs.map((d, i) => <button key={d.storagePath} className={i === docIdx ? 'btn s p' : 'btn s'} onClick={() => { setDocIdx(i); setShowPreview(true) }}>{d.ext} {i + 1}</button>)}
                </div>
                {!sel.docs.length && <p className="mut" style={{ marginTop: 12 }}>No documents attached.</p>}
                {doc && (
                  <div className="prev" style={{ marginTop: 12, height: 'auto', minHeight: 230, padding: 12 }}>
                    <span className="fi" style={{ width: 44, height: 54, borderRadius: 6, background: '#E8F1F7', border: '1px solid #C2D8E6', color: '#1A587F', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 11 }}>{doc.ext}</span>
                    <b>{doc.name}</b>
                    <span className="mut">{doc.meta}</span>
                    {showPreview && <PrivateDocumentPreview autoLoad bucket="verification-docs" key={doc.storagePath} name={doc.name} path={doc.storagePath} />}
                  </div>
                )}
                <div className="col" style={{ gap: 9, marginTop: 14 }}>
                  {!sel.canReview ? (
                    <p className="mut">A newer request exists for this campsite.</p>
                  ) : sel.status === 'pending' ? (
                    <>
                      <button className="btn p w" disabled={busy} onClick={() => void saveDecision(sel.id, { status: 'approved', expectedStatus: 'pending' })}>Approve verification</button>
                      <div className="fld"><span className="lbl">Rejection reason (required to reject)</span>
                        <textarea className="inp" placeholder="Explain what is missing or unclear so the owner can resubmit." value={reason} maxLength={2000} onChange={(e) => setReason(e.target.value)}></textarea>
                      </div>
                      <button className="btn d w" disabled={busy || !reason.trim()} onClick={() => void saveDecision(sel.id, { status: 'rejected', expectedStatus: 'pending', reason: reason.trim() })}>Reject verification</button>
                    </>
                  ) : (
                    <>
                      <div className={sel.status === 'approved' ? 'okmsg' : 'ermsg'}>{sel.status === 'approved' ? 'Approved — the campsite shows the approved badge.' : `Rejected: ${sel.reason}`}</div>
                      <button className="btn w" disabled={busy} onClick={() => void saveDecision(sel.id, { status: 'pending', expectedStatus: sel.status === 'approved' ? 'approved' : 'rejected' })}>Return to pending</button>
                    </>
                  )}
                </div>
              </>
            ) : (
              <p className="mut" style={{ marginTop: 10 }}>Select a request to preview its documents.</p>
            )}
          </div>
        </aside>
      </div>
    </div>
  )
}
