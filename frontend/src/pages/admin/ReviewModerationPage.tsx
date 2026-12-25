import { AdminRowActions } from '../../components/ui/AdminRowActions'
import { AdminDetailDialog } from '../../components/ui/AdminDetailDialog'
import { useState } from 'react'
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
  const selected = reviews.find((review) => review.id === selId)
  const query = q.trim().toLowerCase()
  const list = reviews.filter((review) => inTab(review, tab)
    && (!query || `${review.siteName} ${review.author} ${review.email} ${review.bookingRef}`.toLowerCase().includes(query)))

  async function save(review: AdminReview, action: AdminReviewAction) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await moderateAdminReview(review, action)
      await revalidator.revalidate()
      toast(MODERATION[action].message)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update this review.')
      if (err instanceof ApiError && err.status === 409) await revalidator.revalidate()
    } finally {
      setBusy(false)
    }
  }

  function confirmAction(review: AdminReview, action: AdminReviewAction) {
    setSelId(null)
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
      <section className="card admin-directory-results" aria-label="Review listings">
        <div className="admin-directory-results-heading">
          <h2>Listings</h2>
          <span className="mut" aria-live="polite">{list.length} of {reviews.length} {reviews.length === 1 ? 'review' : 'reviews'}</span>
        </div>
        {list.length > 0 ? (
          <div className="admin-directory-table-scroll" tabIndex={0} role="region" aria-label="Review listings table">
            <table className="tbl admin-directory-table">
              <thead>
                <tr><th scope="col">Campsite</th><th scope="col">Reviewer</th><th scope="col">Rating</th><th scope="col">Date</th><th scope="col">Status</th><th scope="col">Actions</th></tr>
              </thead>
              <tbody>
                {list.map((review) => (
                  <tr key={review.id}>
                    <td>
                      <strong>{review.siteName}</strong>
                      <div className="mut">{review.prov}</div>
                      {review.text && <div className="mut">{review.text.length > 110 ? `${review.text.slice(0, 110)}…` : review.text}</div>}
                    </td>
                    <td>{review.author}<div className="mut">{review.email}</div></td>
                    <td><strong className="star">★ {review.rating.toFixed(1)}</strong><div className="mut">C {review.clean} · I {review.infra}</div></td>
                    <td><time dateTime={review.date}>{fmtDate(review.date)}</time></td>
                    <td><div className="admin-directory-status"><StatusBadge review={review} /><VerifiedBadge review={review} /></div></td>
                    <td>
                      <div className="admin-row-actions">
                        <button className="btn s" disabled={busy} aria-haspopup="dialog" onClick={() => { setError(''); setSelId(review.id) }}>View</button>
                        <AdminRowActions name={`the review by ${review.author} at ${review.siteName}`}>
                          {review.flagged && <button type="button" disabled={busy} onClick={() => confirmAction(review, 'dismiss_flag')}>Dismiss flag</button>}
                          {review.status === 'visible'
                            ? <button type="button" className="admin-action-danger" disabled={busy} onClick={() => confirmAction(review, 'hide')}>Hide review</button>
                            : <button type="button" disabled={busy} onClick={() => confirmAction(review, 'restore')}>Restore review</button>}
                        </AdminRowActions>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty"><h3>No reviews match these filters</h3>{q && <button className="btn" onClick={() => setQ('')}>Clear search</button>}</div>
        )}
      </section>
      <div className="card pad24" style={{ marginTop: 20 }}>
        <h3>Moderation rules</h3>
        <ul className="mut" style={{ margin: '10px 0 0', paddingLeft: 20, lineHeight: 1.9 }}>
          <li>A verified review must be linked to a completed booking.</li>
          <li>Exactly one review is allowed per booking.</li>
          <li>Hidden reviews stay in the record and are excluded from the campsite rating.</li>
        </ul>
      </div>
      {selected && (
        <AdminDetailDialog label="Review details" title={selected.siteName} subtitle={selected.prov} onClose={() => setSelId(null)}>
          <section className="admin-detail-section" aria-label="Review information">
            <dl className="admin-detail-meta">
              <div><dt>Reviewer</dt><dd>{selected.author} · {selected.email}</dd></div>
              <div><dt>Booking</dt><dd>{selected.bookingRef} · <VerifiedBadge review={selected} /></dd></div>
              <div><dt>Ratings</dt><dd>Overall {selected.rating.toFixed(1)} · cleanliness {selected.clean} · infrastructure {selected.infra}</dd></div>
              <div><dt>Date</dt><dd>{fmtDate(selected.date)}</dd></div>
              <div><dt>Status</dt><dd><StatusBadge review={selected} /></dd></div>
              <div><dt>Flagged</dt><dd>{selected.flagged ? selected.flagReason || 'Yes' : 'No'}</dd></div>
              {selected.moderationNote && <div><dt>Moderation note</dt><dd>{selected.moderationNote}</dd></div>}
            </dl>
          </section>
          <section className="admin-detail-section">
            <h4>Review</h4>
            <p className="admin-detail-text">{selected.text}</p>
          </section>
          <footer className="admin-detail-section admin-detail-footer">
            <h4>Moderation actions</h4>
            <div className="row admin-detail-actions">
              {selected.flagged && <button className="btn s" disabled={busy} onClick={() => confirmAction(selected, 'dismiss_flag')}>Dismiss flag</button>}
              {selected.status === 'visible'
                ? <button className="btn d s" disabled={busy} onClick={() => confirmAction(selected, 'hide')}>Hide review</button>
                : <button className="btn p s" disabled={busy} onClick={() => confirmAction(selected, 'restore')}>Restore review</button>}
            </div>
          </footer>
        </AdminDetailDialog>
      )}
    </div>
  )
}
