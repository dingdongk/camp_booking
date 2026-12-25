import { PopupClose } from './PopupClose'
import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { createReport } from '../../api/community'
import { useFeedback } from './Feedback'

export function CampsiteReportDialog({ campsiteId, campsiteName, bookingRef, onClose }: {
  campsiteId: string; campsiteName: string; bookingRef?: string; onClose: () => void
}) {
  const { toast } = useFeedback()
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const [category, setCategory] = useState('')
  const [description, setDescription] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const prefix = bookingRef ? `Booking ${bookingRef}\n\n` : ''

  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal()
  }, [])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const text = description.trim()
    if (busy || !category || text.length < 10) return
    setBusy(true)
    setError('')
    try {
      const evidence = file ? { fileName: file.name, data: await readAsBase64(file) } : undefined
      await createReport(campsiteId, category, prefix + text, evidence)
      toast('Report submitted. Track it in My reports.')
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit your report.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <dialog ref={dialog} className="mod announcement-dialog campsite-report-dialog" aria-labelledby={titleId}
      onClose={onClose} onCancel={(event) => { if (busy) event.preventDefault() }}>
      <header className="announcement-dialog-heading">
        <div>
          <h2 id={titleId}>{bookingRef ? 'Report a booking problem' : 'Report this listing'}</h2>
          <p className="mut">{campsiteName}{bookingRef && ` · ${bookingRef}`}</p>
        </div>
        <PopupClose label="Close report" disabled={busy} onClick={() => dialog.current?.close()} />
      </header>
      <form className="col" style={{ gap: 14 }} onSubmit={(event) => void submit(event)}>
        <label className="fld">
          <span className="lbl">Report category *</span>
          <select className="inp" required disabled={busy} value={category} onChange={(event) => setCategory(event.target.value)}>
            <option value="">Select a category</option>
            <option value="inactive">Inactive campsite</option>
            <option value="overcrowding">Overcrowding</option>
            <option value="inaccurate_info">Inaccurate information</option>
            <option value="other">Other</option>
          </select>
        </label>
        <label className="fld">
          <span className="lbl">What happened? *</span>
          <textarea className="inp" rows={5} required minLength={10} maxLength={4000 - prefix.length} disabled={busy}
            placeholder="Describe what happened, including dates if possible."
            value={description} onChange={(event) => setDescription(event.target.value)} />
          <span className="mut">Enter at least 10 characters.</span>
        </label>
        <label className="fld">
          <span className="lbl">Evidence (optional)</span>
          <input className="inp" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" disabled={busy}
            onChange={(event) => {
              const selected = event.currentTarget.files?.[0] ?? null
              if (selected && selected.size > 10 * 1024 * 1024) {
                event.currentTarget.value = ''
                setFile(null)
                setError('Choose a file of 10 MB or less.')
                return
              }
              setFile(selected)
              setError('')
            }} />
          <span className="mut">JPG, PNG, WebP or PDF, up to 10 MB.</span>
        </label>
        {error && <p className="bg er" role="alert">{error}</p>}
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn" disabled={busy} onClick={() => dialog.current?.close()}>Cancel</button>
          <button type="submit" className="btn p" disabled={busy || !category || description.trim().length < 10}>
            {busy ? 'Submitting…' : 'Submit report'}
          </button>
        </div>
      </form>
    </dialog>
  )
}

function readAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '')
    reader.onerror = () => reject(new Error('Could not read the attachment.'))
    reader.readAsDataURL(file)
  })
}
