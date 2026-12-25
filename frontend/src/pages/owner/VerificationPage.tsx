import { PopupClose } from '../../components/ui/PopupClose'
import { useRef, useState } from 'react'
import { useLoaderData, useRevalidator, useSearchParams, type LoaderFunctionArgs } from 'react-router-dom'
import { getVerification, submitVerification } from '../../api/owner'
import { fetchPrivateFile } from '../../api/uploads'
import { useFeedback } from '../../components/ui/Feedback'
import { fmtDate } from '../../utils/format'
import { VER } from '../../utils/labels'

export async function loader({ request }: LoaderFunctionArgs) {
  return getVerification(new URL(request.url).searchParams.get('site'))
}

const DOC_STATUS: Record<string, [string, string]> = { approved: ['bg ok', 'Approved'], pending: ['bg wa', 'Pending'], rejected: ['bg er', 'Rejected'] }
const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
const MAX_BYTES = 10 * 1024 * 1024
const MAX_FILES = 10

function readAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve((reader.result as string).split(',')[1] ?? '')
    reader.onerror = () => reject(new Error('Could not read this file.'))
    reader.readAsDataURL(file)
  })
}

export default function OwnerVerificationPage() {
  const { sites, site, request, nextReconfirmation } = useLoaderData<typeof loader>()
  const [, setParams] = useSearchParams()
  const revalidator = useRevalidator()
  const { toast } = useFeedback()
  const [form, setForm] = useState({ type: '', ref: '', note: '' })
  const [files, setFiles] = useState<{ name: string; data: string }[]>([])
  const fileInputRef = useRef<HTMLInputElement>(null)
  const submitCardRef = useRef<HTMLDivElement>(null)
  const status = request?.status ?? 'none'
  const reviewed = status === 'approved' || status === 'rejected'
  const docs = request?.docs ?? []
  const [previewIdx, setPreviewIdx] = useState<number | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [previewLoading, setPreviewLoading] = useState(false)

  async function onChooseFiles(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(e.target.files ?? [])
    e.target.value = ''
    const room = MAX_FILES - files.length
    if (picked.length > room) toast(`You can attach up to ${MAX_FILES} files in one submission.`)

    const valid: { name: string; data: string }[] = []
    for (const candidate of picked.slice(0, Math.max(room, 0))) {
      if (!ACCEPTED_TYPES.includes(candidate.type)) {
        toast(`${candidate.name}: please choose a PDF, JPG, PNG or WebP file.`)
        continue
      }
      if (candidate.size > MAX_BYTES) {
        toast(`${candidate.name}: file must be 10 MB or smaller.`)
        continue
      }
      valid.push({ name: candidate.name, data: await readAsBase64(candidate) })
    }
    if (valid.length) setFiles((prev) => [...prev, ...valid])
  }

  async function submit() {
    if (!form.type) {
      toast('Please select a document type.')
      return
    }
    if (files.length === 0) {
      toast('Please choose at least one file.')
      return
    }
    try {
      const documents = files.map((f) => ({ docType: form.type, referenceNo: form.ref || undefined, fileName: f.name, data: f.data }))
      await submitVerification(site.id, documents, form.note || undefined)
      setForm({ type: '', ref: '', note: '' })
      setFiles([])
      revalidator.revalidate()
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not submit your documents. Please try again.')
    }
  }

  async function showPreview(index: number) {
    setPreviewIdx(index)
    setPreviewLoading(true)
    try {
      const blob = await fetchPrivateFile('verification-docs', docs[index].storagePath)
      setPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev)
        return URL.createObjectURL(blob)
      })
    } catch (err) {
      toast(err instanceof Error ? err.message : `Could not preview ${docs[index].name}.`)
      setPreviewIdx(null)
    } finally {
      setPreviewLoading(false)
    }
  }

  function closePreview() {
    if (previewUrl) URL.revokeObjectURL(previewUrl)
    setPreviewUrl(null)
    setPreviewIdx(null)
  }

  return (
    <div className="wrap">
      <div className="sec">
        <div><h1 style={{ fontSize: 27 }}>Verification documents</h1><p className="mut" style={{ marginTop: 6 }}>Submit documents so an administrator can approve your campsite and show the approved badge.</p></div>
        <div className="row mla" style={{ marginLeft: 'auto' }}>
          <div className="fld" style={{ flex: '0 0 240px' }}><span className="lbl">Campsite</span>
            <select className="inp" value={site.id} onChange={(e) => setParams({ site: e.target.value }, { preventScrollReset: true })}>
              {sites.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          </div>
        </div>
      </div>
      <div className="body" style={{ gap: 22, alignItems: 'flex-start' }}>
        <div className="main" style={{ flex: '999 1 520px' }}>
          <div className="card pad24">
            <div className="sec"><h3>Current status</h3><span className={`${VER[status][0]} mla`} style={{ marginLeft: 'auto' }}>{VER[status][1]}</span></div>
            <div className="kv" style={{ marginTop: 4 }}>
              <span className="k">Campsite</span><span><b>{site.name}</b></span>
              <span className="k">Last submission</span><span>{request ? fmtDate(request.date) : 'Never submitted'}</span>
              <span className="k">Reviewed by</span><span>{reviewed ? 'Vo Quoc Dat (administrator)' : 'Not reviewed yet'}</span>
              <span className="k">Next re-confirmation</span><span>{status === 'approved' && nextReconfirmation ? fmtDate(nextReconfirmation) : 'After approval'}</span>
            </div>
            {status === 'rejected' && (
              <>
                <div className="ermsg" style={{ marginTop: 14 }}><b>Administrator feedback:</b> {request?.reason}</div>
                <button className="btn p" style={{ marginTop: 12 }} onClick={() => submitCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>Resubmit documents</button>
              </>
            )}
            {status === 'pending' && <div className="okmsg" style={{ marginTop: 14 }}>Your documents are with an administrator. You will be notified when a decision is made — usually within 3 working days.</div>}
            {status === 'approved' && <div className="okmsg" style={{ marginTop: 14 }}>This campsite is approved. Keep it current by confirming it is still active every three months.</div>}
          </div>

          <div ref={submitCardRef} className="card pad24" style={{ marginTop: 18 }}>
            <h3>Submit a document</h3>
            <div className="col" style={{ gap: 14, marginTop: 14 }}>
              <div className="fld"><span className="lbl">Document type *</span>
                <select className="inp" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
                  <option value="">Select a document type</option>
                  <option value="Business registration">Business registration</option>
                  <option value="Land use document">Land use document</option>
                  <option value="Fire safety certificate">Fire safety certificate</option>
                  <option value="Owner identity document">Owner identity document</option>
                  <option value="Environmental permit">Environmental permit</option>
                </select>
              </div>
              <div className="fld"><span className="lbl">Reference / number</span><input className="inp" type="text" placeholder="e.g. 0312-LD-2026" value={form.ref} onChange={(e) => setForm({ ...form, ref: e.target.value })} /></div>
              <div className="fld"><span className="lbl">Notes for the administrator</span><textarea className="inp" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })}></textarea></div>
              <div className="up"><b>Upload the file(s)</b><span className="mut">PDF, JPG, PNG or WebP, up to 10 MB each, up to {MAX_FILES} files</span>
                <input ref={fileInputRef} type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp" style={{ display: 'none' }} onChange={onChooseFiles} />
                <button className="btn s" onClick={() => fileInputRef.current?.click()}>Choose files</button><span className="mut">{files.length === 0 ? 'No file chosen' : `${files.length} file${files.length > 1 ? 's' : ''} chosen`}</span></div>
              {files.length > 0 && (
                <div className="col" style={{ gap: 6 }}>
                  {files.map((f, i) => (
                    <div key={`${f.name}-${i}`} className="row" style={{ gap: 8, justifyContent: 'space-between' }}>
                      <span className="mut">{f.name}</span>
                      <button className="btn g s" onClick={() => setFiles(files.filter((_, idx) => idx !== i))}>Remove</button>
                    </div>
                  ))}
                </div>
              )}
              <div className="row">
                <button className="btn p" onClick={submit}>Submit for verification</button>
                <button className="btn g" onClick={() => { setForm({ type: '', ref: '', note: '' }); setFiles([]) }}>Clear form</button>
              </div>
            </div>
          </div>

          <div className="card pad24" style={{ marginTop: 18 }}>
            <h3>Uploaded documents</h3>
            {request?.note && <p className="mut" style={{ marginTop: 10 }}><b>Your note to the administrator:</b> {request.note}</p>}
            <div className="col" style={{ gap: 10, marginTop: 14 }}>
              {docs.map((d, i) => (
                <div key={d.name} className="doc">
                  <span className="fi">{d.ext}</span>
                  <span style={{ flex: '1 1 180px', minWidth: 0 }}><b>{d.name}</b><div className="mut">{d.meta}</div></span>
                  <span className={DOC_STATUS[d.status][0]}>{DOC_STATUS[d.status][1]}</span>
                  <button className="btn s" onClick={() => showPreview(i)}>Preview</button>
                </div>
              ))}
              {!docs.length && (
                <div className="empty"><span className="ic">📄</span><h4>No documents yet</h4><p className="mut">Submit your first document to request the approved badge.</p></div>
              )}
            </div>
          </div>
        </div>
        <aside style={{ flex: '0 0 310px' }}>
          <div className="card pad24">
            <h3>What administrators check</h3>
            <ul className="mut" style={{ margin: '12px 0 0', paddingLeft: 20, lineHeight: 1.9 }}>
              <li>The document is valid and readable</li>
              <li>Names match the owner account</li>
              <li>The address matches the listing</li>
              <li>Fire safety and capacity are plausible</li>
            </ul>
            <div className="hr"></div>
            <h4>Status meanings</h4>
            <div className="col" style={{ gap: 8, marginTop: 10 }}>
              <div className="row" style={{ gap: 8 }}><span className="bg wa">Pending</span><span className="mut">With an administrator</span></div>
              <div className="row" style={{ gap: 8 }}><span className="bg ok">Approved</span><span className="mut">Badge shown to campers</span></div>
              <div className="row" style={{ gap: 8 }}><span className="bg er">Rejected</span><span className="mut">Fix and resubmit</span></div>
            </div>
          </div>
        </aside>
      </div>
      {previewIdx !== null && (
        <div className="ovl">
          <div className="mod wide">
            <div className="popup-heading"><h3>{docs[previewIdx].name}</h3><PopupClose label="Close document preview" onClick={closePreview} /></div>
            <div style={{ position: 'relative', marginTop: 14 }}>
              {previewLoading && <p className="mut">Loading…</p>}
              {!previewLoading && previewUrl && (
                docs[previewIdx].ext === 'PDF'
                  ? <iframe src={previewUrl} style={{ width: '100%', height: 480, border: 0, borderRadius: 10 }} title={docs[previewIdx].name} />
                  : <img src={previewUrl} alt={docs[previewIdx].name} style={{ width: '100%', maxHeight: 480, objectFit: 'contain', borderRadius: 10 }} />
              )}
              {docs.length > 1 && (
                <>
                  <button className="btn s tl" style={{ top: '50%', transform: 'translateY(-50%)' }} onClick={() => showPreview((previewIdx - 1 + docs.length) % docs.length)}>‹</button>
                  <button className="btn s tr" style={{ top: '50%', transform: 'translateY(-50%)' }} onClick={() => showPreview((previewIdx + 1) % docs.length)}>›</button>
                </>
              )}
            </div>
            <p className="mut" style={{ marginTop: 10 }}>{docs[previewIdx].meta}{docs.length > 1 ? ` · ${previewIdx + 1}/${docs.length}` : ''}</p>
          </div>
        </div>
      )}
    </div>
  )
}
