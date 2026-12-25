import { PopupClose } from './PopupClose'
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { listPublishedAnnouncements, markAnnouncementRead, type PublishedAnnouncement } from '../../api/announcements'
import { useSession } from '../../auth/session'
import { fmtDate } from '../../utils/format'

const READ_EVENT = 'vc:announcement-read'

function noticeLabel(kind: PublishedAnnouncement['kind']) {
  switch (kind) {
    case 'announcement': return 'VietCamp'
    case 'verification_decision': return 'Verification'
    case 'booking_status': return 'Booking update'
    default: return 'Report update'
  }
}

export function AnnouncementInbox({ mode }: { mode: 'bell' | 'page' }) {
  const user = useSession()
  if (!user || user.role === 'admin') return null
  const bellTo = mode === 'bell'
    ? user.role === 'owner' ? '/owner/announcements' : '/me/announcements'
    : undefined
  return <Inbox key={user.id} bellTo={bellTo} />
}

function Inbox({ bellTo }: { bellTo?: string }) {
  const [items, setItems] = useState<PublishedAnnouncement[]>([])
  const [selected, setSelected] = useState<PublishedAnnouncement | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState(false)
  const [readError, setReadError] = useState(false)
  const [marking, setMarking] = useState(false)
  const [previewFilter, setPreviewFilter] = useState<'all' | 'unread'>('all')
  const [searchParams, setSearchParams] = useSearchParams()
  const noticeId = bellTo ? null : searchParams.get('notice')
  const openedFromLink = useRef<string | null>(null)
  const popover = useRef<HTMLDivElement>(null)
  const popoverId = useId()
  const currentRequest = useRef(0)
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const unread = items.filter((item) => !item.isRead).length
  const actionUrl = selected?.actionUrl
  const isVerificationLink = selected?.kind === 'verification_decision' && /^\/owner\/verification\?site=[a-f0-9-]{36}$/i.test(actionUrl ?? '')
  const isReportLink = selected?.kind.startsWith('report_') && actionUrl === '/me/reports'
  const isBookingLink = selected?.kind === 'booking_status' && /^\/(?:owner|me)\/bookings\/[a-f0-9-]{36}$/i.test(actionUrl ?? '')
  const actionLabel = isVerificationLink ? 'View verification' : isReportLink ? 'View my reports' : isBookingLink ? 'View booking' : null

  const refresh = useCallback(async () => {
    const request = ++currentRequest.current
    try {
      const result = await listPublishedAnnouncements()
      if (currentRequest.current === request) {
        setItems(result)
        setError(false)
      }
    } catch {
      if (currentRequest.current === request) setError(true)
    } finally {
      if (currentRequest.current === request) setLoaded(true)
    }
  }, [])

  useEffect(() => {
    void refresh()
    const update = () => { void refresh() }
    window.addEventListener(READ_EVENT, update)
    window.addEventListener('focus', update)
    const timer = bellTo
      ? window.setInterval(() => { if (!document.hidden) update() }, 30000)
      : undefined
    return () => {
      window.removeEventListener(READ_EVENT, update)
      window.removeEventListener('focus', update)
      window.clearInterval(timer)
      currentRequest.current += 1
    }
  }, [bellTo, refresh])

  const openNotice = useCallback(async (item: PublishedAnnouncement) => {
    setSelected(item)
    setReadError(false)
    if (dialog.current && !dialog.current.open) dialog.current.showModal()
    if (item.isRead) return

    setMarking(true)
    try {
      await markAnnouncementRead(item.id)
      currentRequest.current += 1
      setItems((previous) => previous.map((notice) => notice.id === item.id ? { ...notice, isRead: true } : notice))
      setSelected((previous) => previous?.id === item.id ? { ...previous, isRead: true } : previous)
      window.dispatchEvent(new Event(READ_EVENT))
    } catch {
      setReadError(true)
    } finally {
      setMarking(false)
    }
  }, [])

  useEffect(() => {
    if (!noticeId) {
      openedFromLink.current = null
      return
    }
    const item = items.find((entry) => entry.id === noticeId)
    if (!item || openedFromLink.current === noticeId) return
    openedFromLink.current = noticeId
    void openNotice(item)
  }, [items, noticeId, openNotice])

  function closeNotice() {
    setSelected(null)
    if (noticeId) {
      const next = new URLSearchParams(searchParams)
      next.delete('notice')
      setSearchParams(next, { replace: true })
    }
  }

  const list = (
    <div className="announcement-inbox-list">
      {error && (
        <div className="row">
          <p>Could not load announcements.</p>
          <button type="button" className="btn s" onClick={() => void refresh()}>Retry</button>
        </div>
      )}
      {!loaded && !error && <p className="mut">Loading announcements…</p>}
      {loaded && !error && items.length === 0 && <p className="mut">No announcements yet.</p>}
      {items.map((item) => (
        <button type="button" className="announcement-inbox-item" key={item.id} disabled={marking} onClick={() => void openNotice(item)}>
          <span className={item.isRead ? 'announcement-dot read' : 'announcement-dot'} role="img"
            aria-label={item.isRead ? 'Read' : 'Unread'} />
          <span className="announcement-sender-avatar" aria-hidden="true">VC</span>
          <span className="announcement-inbox-summary">
            <strong>{item.title}</strong>
            <small>{noticeLabel(item.kind)}</small>
            <span className="announcement-preview-snippet">{item.body}</span>
          </span>
          {item.publishedAt && (
            <span className="announcement-posted">
              <small>Posted on</small>
              <time dateTime={item.publishedAt}>{fmtDate(item.publishedAt, true)}</time>
            </span>
          )}
        </button>
      ))}
    </div>
  )

  if (bellTo) {
    const recent = items.filter((item) => previewFilter === 'all' || !item.isRead).slice(0, 6)
    return (
      <>
        <button type="button" className="announcement-bell" popoverTarget={popoverId}
          aria-label={unread ? `Announcements, ${unread} unread` : 'Announcements'} title="Announcements"
          onClick={(event) => {
            if (!popover.current || popover.current.matches(':popover-open')) return
            const anchor = event.currentTarget.getBoundingClientRect()
            const width = Math.min(360, window.innerWidth - 24)
            const top = Math.max(12, Math.min(anchor.bottom + 10, window.innerHeight - 160))
            popover.current.style.top = `${top}px`
            popover.current.style.maxHeight = `${Math.min(480, window.innerHeight - top - 12)}px`
            popover.current.style.left = `${Math.max(12, Math.min(anchor.right - width, window.innerWidth - width - 12))}px`
            void refresh()
          }}>
          <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
            <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" />
          </svg>
          {unread > 0 && <span className="announcement-count" aria-hidden="true">{unread > 99 ? '99+' : unread}</span>}
        </button>
        <div ref={popover} id={popoverId} popover="auto" className="announcement-preview">
          <div className="announcement-preview-header">
            <h2>Announcements</h2>
            <Link to={bellTo} onClick={() => popover.current?.hidePopover()}>See all</Link>
          </div>
          <div className="announcement-preview-filters" aria-label="Filter announcements" role="group">
            <button type="button" aria-pressed={previewFilter === 'all'} onClick={() => setPreviewFilter('all')}>All</button>
            <button type="button" aria-pressed={previewFilter === 'unread'} onClick={() => setPreviewFilter('unread')}>Unread</button>
          </div>
          <div className="announcement-preview-list">
            {error && <p className="mut">Could not load announcements.</p>}
            {!loaded && !error && <p className="mut">Loading announcements…</p>}
            {loaded && !error && recent.length === 0 && <p className="mut">{previewFilter === 'unread' ? 'No unread announcements.' : 'No announcements yet.'}</p>}
            {recent.map((item) => (
              <Link className="announcement-preview-item" key={item.id} to={`${bellTo}?notice=${item.id}`}
                onClick={() => popover.current?.hidePopover()}>
                <span className="announcement-inbox-summary">
                  <strong>{item.title}</strong>
                  <span className="announcement-preview-snippet">{item.body}</span>
                  {item.publishedAt && <small>{fmtDate(item.publishedAt)}</small>}
                </span>
                <span className={item.isRead ? 'announcement-dot read' : 'announcement-dot'} role="img"
                  aria-label={item.isRead ? 'Read' : 'Unread'} />
              </Link>
            ))}
          </div>
        </div>
      </>
    )
  }

  return (
    <>
      <div className="wrap">
        <div className="sec"><h1>Announcements</h1></div>
        <div className="card pad24">{list}</div>
      </div>

      <dialog ref={dialog} className="mod announcement-dialog" aria-labelledby={titleId} onClose={closeNotice}>
        <header className="announcement-dialog-heading">
          <div className="announcement-author">
            <span className="announcement-sender-avatar" aria-hidden="true">VC</span>
            <div>
              <strong>VietCamp</strong>
              {selected?.publishedAt && <time dateTime={selected.publishedAt}>Posted {fmtDate(selected.publishedAt, true)}</time>}
            </div>
          </div>
          <PopupClose label="Close announcement" onClick={() => dialog.current?.close()} />
        </header>
        <h2 className="announcement-article-title" id={titleId}>{selected?.title ?? 'Announcements'}</h2>
        {selected ? (
          <>
            <div className="announcement-message">{selected.body}</div>
            {actionUrl && actionLabel && (
              <Link className="btn s" style={{ marginTop: 16 }} to={actionUrl}>
                {actionLabel}
              </Link>
            )}
            {readError && (
              <div className="row" role="alert">
                <p>Could not save the read status.</p>
                <button type="button" className="btn s" disabled={marking} onClick={() => void openNotice(selected)}>Retry</button>
              </div>
            )}
          </>
        ) : null}
      </dialog>
    </>
  )
}
