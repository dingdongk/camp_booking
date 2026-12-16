import { useEffect, useRef, useState } from 'react'
import { useLoaderData, useRevalidator, type LoaderFunctionArgs } from 'react-router-dom'
import { listReviews, moderateAdminReview, type AdminReview, type AdminReviewAction } from '../../api/admin'
import { ApiError } from '../../api/client'
import { requireRole } from '../../auth/guard'
import { useFeedback } from '../../components/ui/Feedback'
import { fmtDate } from '../../utils/format'

export async function loader(args: LoaderFunctionArgs) {
  await requireRole('admin')(args)
  return { reviews: await listReviews() }
}

const TABS = [['all', 'All reviews'], ['flagged', 'Reported'], ['visible', 'Published'], ['hidden', 'Hidden']] as const
type Tab = (typeof TABS)[number][0]
const inTab = (r: AdminReview, t: Tab) => t === 'all' || (t === 'flagged' ? r.flagged : r.status === t)

function StatusBadge({ review }: { review: AdminReview }) {
  if (review.status === 'hidden') return <span className="bg er">Hidden</span>
  return review.flagged ? <span className="bg wa">Reported</span> : <span className="bg ok">Published</span>
}

function VerifiedBadge({ review }: { review: AdminReview }) {
  return review.verifiedBooking ? <span className="bg ok">Verified booking</span> : <span className="bg mu">Unverified</span>
}

const MODERATION = {
  hide: {
    title: 'Hide this review?', body: 'The review will be removed from the campsite rating and public listings.',
    ok: 'Hide review', danger: true, message: 'Review hidden.',
  },
  restore: {
    title: 'Restore this review?', body: 'The review will appear publicly and count towards the campsite rating.',
    ok: 'Restore review', danger: false, message: 'Review restored.',
  },
  dismiss_flag: {
    title: 'Dismiss this flag?', body: 'This clears the flag while keeping the current review visibility.',
    ok: 'Dismiss flag', danger: false, message: 'Review flag dismissed.',
  },
}

export default function ReviewModerationPage() {
  const { reviews } = useLoaderData<typeof loader>()
  const { confirm, toast } = useFeedback()
  const revalidator = useRevalidator()
  const [tab, setTab] = useState<Tab>('all')
  const [q, setQ] = useState('')
  const [selId, setSelId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  const selected = reviews.find((review) => review.id === selId)
  const isOpen = selected !== undefined
  const query = q.trim().toLowerCase()
  const list = reviews.filter((review) => inTab(review, tab)
    && (!query || `${review.siteName} ${review.author} ${review.email} ${review.bookingRef}`.toLowerCase().includes(query)))

  useEffect(() => {
    if (isOpen && dialog.current && !dialog.current.open) dialog.current.showModal()
  }, [isOpen])

  function closeDetails() {
    dialog.current?.close()
    setSelId(null)
  }

  async function save(review: AdminReview, action: AdminReviewAction) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await moderateAdminReview(review, action)
      await revalidator.revalidate()
      toast(MODERATION[action].message, 10_000)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update this review.')
      if (err instanceof ApiError && err.status === 409) await revalidator.revalidate()
    } finally {
      setBusy(false)
    }
  }

  function confirmAction(review: AdminReview, action: AdminReviewAction) {
    closeDetails()
    const { title, body, ok, danger } = MODERATION[action]
    confirm({ title, body, ok, danger, onConfirm: () => void save(review, action) })
  }

  return (
    <div className="wrap">
      <div className="sec">
        <div><h1 style={{ fontSize: 27 }}>Review moderation</h1>
          <p className="mut" style={{ marginTop: 6 }}>{reviews.length} reviews · {reviews.filter((r) => r.flagged).length} reported · {reviews.filter((r) => r.status === 'hidden').length} hidden</p></div>
        <div className="fld" style={{ flex: '0 1 260px', marginLeft: 'auto' }}>
          <input className="inp" aria-label="Search reviews" type="search" placeholder="Campsite, reviewer or booking" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>
      <div className="tabs">
        {TABS.map(([key, label]) => <button key={key} className={tab === key ? 'on' : ''} onClick={() => setTab(key)}>{label} ({reviews.filter((r) => inTab(r, key)).length})</button>)}
      </div>
      {error && <p className="ermsg" role="alert">{error}</p>}
      {list.length ? (
        <div className="tw" role="region" aria-label="Reviews" tabIndex={0}>
          <table className="tbl">
            <thead><tr><th scope="col">Campsite</th><th scope="col">Reviewer</th><th scope="col">Rating</th><th scope="col">Review</th><th scope="col">Date</th><th scope="col">Verified</th><th scope="col">Status</th><th scope="col">Actions</th></tr></thead>
            <tbody>{list.map((r) => (
              <tr key={r.id}>
                <td><b>{r.siteName}</b><div className="mut">{r.prov}</div></td>
                <td>{r.author}<div className="mut">{r.email}</div></td>
                <td><span className="star">★ {r.rating.toFixed(1)}</span><div className="mut">C {r.clean} · I {r.infra}</div></td>
                <td style={{ maxWidth: 320, overflowWrap: 'anywhere' }}>{r.text.length > 110 ? `${r.text.slice(0, 110)}…` : r.text}</td>
                <td><time dateTime={r.date}>{fmtDate(r.date)}</time></td>
                <td><VerifiedBadge review={r} /></td>
                <td><StatusBadge review={r} /></td>
                <td><div className="ac">
                  <button className="btn s" disabled={busy} onClick={() => { setError(''); setSelId(r.id) }}>Details</button>
                  {r.status === 'visible'
                    ? <button className="btn d s" disabled={busy} onClick={() => confirmAction(r, 'hide')}>Hide</button>
                    : <button className="btn p s" disabled={busy} onClick={() => confirmAction(r, 'restore')}>Restore</button>}
                </div></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ) : <div className="card empty"><h3>No reviews match these filters</h3>{q && <button className="btn" onClick={() => setQ('')}>Clear search</button>}</div>}
      <div className="card pad24" style={{ marginTop: 20 }}>
        <h3>Moderation rules</h3>
        <ul className="mut" style={{ margin: '10px 0 0', paddingLeft: 20, lineHeight: 1.9 }}>
          <li>A verified review must be linked to a completed booking.</li>
          <li>Exactly one review is allowed per booking.</li>
          <li>Hidden reviews stay in the record and are excluded from the campsite rating.</li>
        </ul>
      </div>
      {selected && <dialog ref={dialog} className="mod admin-review-dialog" aria-labelledby="review-details-title" onCancel={(event) => {
        event.preventDefault()
        closeDetails()
      }}>
        <div className="admin-dialog-header">
          <h3 id="review-details-title">Review details</h3>
          <button type="button" className="admin-dialog-close" aria-label="Close review details" onClick={closeDetails}><span aria-hidden="true">×</span></button>
        </div>
        <div className="kv" style={{ overflowWrap: 'anywhere' }}>
          <span className="k">Campsite</span><span><b>{selected.siteName}</b></span>
          <span className="k">Reviewer</span><span>{selected.author} · {selected.email}</span>
          <span className="k">Booking</span><span>{selected.bookingRef} · <VerifiedBadge review={selected} /></span>
          <span className="k">Ratings</span><span>Overall {selected.rating.toFixed(1)} · cleanliness {selected.clean} · infrastructure {selected.infra}</span>
          <span className="k">Date</span><span>{fmtDate(selected.date)}</span>
          <span className="k">Status</span><span><StatusBadge review={selected} /></span>
          <span className="k">Flagged</span><span>{selected.flagged ? selected.flagReason || 'Yes' : 'No'}</span>
          {selected.moderationNote && <><span className="k">Moderation note</span><span>{selected.moderationNote}</span></>}
        </div>
        <div className="hr"></div>
        <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{selected.text}</p>
        <div className="row" style={{ marginTop: 18, justifyContent: 'flex-end', gap: 9 }}>
          {selected.flagged && <button className="btn s" disabled={busy} onClick={() => confirmAction(selected, 'dismiss_flag')}>Dismiss flag</button>}
          {selected.status === 'visible'
            ? <button className="btn d s" disabled={busy} onClick={() => confirmAction(selected, 'hide')}>Hide review</button>
            : <button className="btn p s" disabled={busy} onClick={() => confirmAction(selected, 'restore')}>Restore review</button>}
        </div>
      </dialog>}
    </div>
  )
}
