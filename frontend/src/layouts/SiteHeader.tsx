import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { logout, useSession, type SessionUser } from '../auth/session'
import { AccountAvatar } from '../components/ui/AccountAvatar'
import { ROLE_LABEL } from '../utils/labels'
import { AnnouncementBell } from './AnnouncementBell'
import { Brand, NavButton } from './NavButton'

const AREA_LINKS = {
  camper: [
    ['/me', 'Dashboard'],
    ['/me/bookings', 'My bookings'],
    ['/me/favorites', 'Favorites'],
    ['/me/reviews', 'My reviews'],
    ['/me/reports', 'My reports'],
    ['/me/profile', 'Profile'],
  ],
  owner: [['/owner', 'Owner dashboard'], ['/owner/profile', 'Profile']],
  admin: [['/admin', 'Admin dashboard']],
} as const

export default function SiteHeader() {
  const user = useSession()
  const navigate = useNavigate()
  const location = useLocation()

  async function handleLogOut() {
    await logout()
    navigate('/')
  }

  return (
    <header className="hdr">
      <Brand />
      <nav className="nav" aria-label="Main navigation">
        <NavButton to="/">Home</NavButton>
        <NavButton to="/search">Find campsites</NavButton>
        <NavButton to="/chat">AI assistant</NavButton>
      </nav>
      <div className="right">
        {user ? (
          <>
            {user.role === 'camper' && <AnnouncementBell />}
            {user.role === 'owner' && <AnnouncementBell />}
            <AreaDropdown key={location.key} user={user} onLogout={handleLogOut} />
          </>
        ) : (
          <>
            <Link className="btn s" to="/login">Log in</Link>
            <Link className="btn p s" to="/register">Sign up</Link>
          </>
        )}
      </div>
    </header>
  )
}

function AreaDropdown({ user, onLogout }: { user: SessionUser; onLogout: () => Promise<void> }) {
  const links = AREA_LINKS[user.role]
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return

    function closeOnOutsideClick(event: PointerEvent) {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false)
    }

    document.addEventListener('pointerdown', closeOnOutsideClick)
    return () => document.removeEventListener('pointerdown', closeOnOutsideClick)
  }, [open])

  return (
    <div
      className="area-dropdown"
      ref={root}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !open) return
        setOpen(false)
        trigger.current?.focus()
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
      }}
    >
      <button
        className="area-trigger"
        type="button"
        ref={trigger}
        aria-expanded={open}
        aria-controls="my-area-links"
        onClick={() => setOpen(!open)}
      >
        <AccountAvatar name={user.fullName} url={user.avatarUrl} className="account-avatar" />
        <span className="account-details">
          <strong>{user.fullName}</strong>
          <small>{ROLE_LABEL[user.role]}</small>
        </span>
        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none">
          <path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <nav className="area-panel" id="my-area-links" aria-label="My area" hidden={!open}>
        {links.map(([to, label]) => (
          <NavLink key={to} to={to} end={to !== '/me/bookings'} onClick={() => setOpen(false)}>
            <AccountIcon name={label} />
            {label}
          </NavLink>
        ))}
        <div className="area-panel-footer">
          <button type="button" onClick={() => { setOpen(false); void onLogout() }}>
            <AccountIcon name="Log out" />
            Log out
          </button>
        </div>
      </nav>
    </div>
  )
}

const ACCOUNT_ICONS: Record<string, string> = {
  Profile: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
  'My bookings': 'M8 6V4h8v2M7 6v14m10-14v14M4 6h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2Z',
  Favorites: 'M20.8 5.6a5.4 5.4 0 0 0-7.7 0L12 6.7l-1.1-1.1a5.4 5.4 0 1 0-7.7 7.6L12 22l8.8-8.8a5.4 5.4 0 0 0 0-7.6Z',
  'My reviews': 'M12 2.5l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5-5.8-3.1-5.8 3.1 1.1-6.5-4.7-4.6 6.5-.9Z',
  'My reports': 'M6 22V3m0 1c4-4 8 4 13 0v11c-5 4-9-4-13 0',
  'Log out': 'M10 17l5-5-5-5m5 5H3m10-8h6a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-6',
}

function AccountIcon({ name }: { name: string }) {
  return (
    <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
      <path d={ACCOUNT_ICONS[name] ?? 'M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z'} />
    </svg>
  )
}
