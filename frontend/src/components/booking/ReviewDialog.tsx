import { PopupClose } from '../ui/PopupClose'
import { useState } from 'react'
import { createReview, updateReview } from '../../api/community'

function Stars({ value, onChange, label }: { value: number; onChange: (n: number) => void; label: string }) {
  return (
    <div className="stars">
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} className={value >= n ? 'on' : ''} onClick={() => onChange(n)} aria-label={label}>★</button>
      ))}
    </div>
  )
}

export function ReviewDialog({
  site,
  dates,
  bookingId,
  existing,
  onClose,
  onSaved,
}: {
  site: string
  dates: string
  bookingId?: string
  existing?: { id: string; rating: number; clean: number; infra: number; text: string }
  onClose: () => void
  onSaved?: () => void
}) {
  const [rv, setRv] = useState({
    rating: existing?.rating ?? 0,
    clean: existing?.clean ?? 0,
    infra: existing?.infra ?? 0,
    text: existing?.text ?? '',
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit() {
    if (rv.rating < 1 || rv.clean < 1 || rv.infra < 1) {
      setError('Please rate overall, cleanliness and infrastructure.')
      return
    }
    if (rv.text.trim().length < 10) {
      setError('Your review must be at least 10 characters.')
      return
    }
    setError('')
    setBusy(true)
    try {
      if (existing) {
        await updateReview(existing.id, { rating: rv.rating, cleanliness: rv.clean, infrastructure: rv.infra, body: rv.text })
      } else {
        await createReview({ bookingId: bookingId!, rating: rv.rating, cleanliness: rv.clean, infrastructure: rv.infra, body: rv.text })
      }
      onSaved?.()
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save your review.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="ovl">
      <div className="mod wide">
        <div className="popup-heading"><h3>Review your stay</h3><PopupClose label="Close review" disabled={busy} onClick={onClose} /></div>
        <p className="mut">{site} · {dates} · one verified review per completed booking</p>
        <div className="col" style={{ gap: 16, marginTop: 16 }}>
          <div className="row" style={{ gap: 28 }}>
            <div className="fld"><span className="lbl">Overall rating *</span><Stars value={rv.rating} onChange={(n) => setRv({ ...rv, rating: n })} label="Rate" /></div>
            <div className="fld"><span className="lbl">Cleanliness *</span><Stars value={rv.clean} onChange={(n) => setRv({ ...rv, clean: n })} label="Rate cleanliness" /></div>
            <div className="fld"><span className="lbl">Infrastructure *</span><Stars value={rv.infra} onChange={(n) => setRv({ ...rv, infra: n })} label="Rate infrastructure" /></div>
          </div>
          <div className="fld"><span className="lbl">Your review *</span>
            <textarea className="inp" placeholder="What was the campsite like? Facilities, cleanliness, the owner, the surroundings." value={rv.text} onChange={(e) => setRv({ ...rv, text: e.target.value })}></textarea>
          </div>
          {error && <span className="ermsg">{error}</span>}
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button className="btn" onClick={onClose} disabled={busy}>Cancel</button>
            <button className="btn p" onClick={() => void handleSubmit()} disabled={busy}>{existing ? 'Save changes' : 'Publish review'}</button>
          </div>
        </div>
      </div>
    </div>
  )
}
