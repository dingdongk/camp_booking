import { Outlet, useNavigate } from 'react-router-dom'
import { logout, useSession } from '../auth/session'
import { ROLE_LABEL } from '../utils/labels'
import { initials } from '../utils/format'
import { Brand, NavButton } from './NavButton'

const MENUS = {
  owner: {
    title: 'Owner workspace',
    items: [
      ['/owner', 'Dashboard'], ['/owner/campsites', 'My campsites'], ['/owner/campsites/edit', 'Create / edit campsite'],
      ['/owner/availability', 'Availability & capacity'], ['/owner/bookings', 'Booking management'],
      ['/owner/check-in', 'Check-in / check-out'], ['/owner/verification', 'Verification documents'],
      ['/owner/profile', 'Profile & settings'],
    ],
  },
  admin: {
    title: 'Administration',
    items: [
      ['/admin', 'Dashboard'], ['/admin/users', 'User management'], ['/admin/campsites', 'Campsite management'],
      ['/admin/verification', 'Campsite verification'], ['/admin/reports', 'Reports & complaints'],
      ['/admin/reviews', 'Review moderation'], ['/admin/announcements', 'Announcements'],
    ],
  },
} as const

/** Owner and admin areas: dark sidebar instead of the top header. */
export default function WorkspaceLayout({ role }: { role: keyof typeof MENUS }) {
  const m = MENUS[role]
  const user = useSession()
  const navigate = useNavigate()

  async function handleLogOut() {
    await logout()
    navigate('/')
  }

  return (
    <div className="body">
      <aside className="side">
        <Brand light style={{ padding: '6px 10px 14px' }} />
        <div className="sh">{m.title}</div>
        {m.items.map(([to, label]) => (
          <NavButton key={to} to={to}>{label}</NavButton>
        ))}
        <div className="sh">Signed in</div>
        <div style={{ display: 'flex', gap: 9, alignItems: 'center', padding: '4px 12px 10px' }}>
          <span className="av" style={{ background: '#E4EFE8', color: '#0D2B1E' }}>{user ? initials(user.fullName) : ''}</span>
          <span style={{ fontSize: 13 }}>{user?.fullName}<br /><span style={{ color: '#86A596', fontSize: 12 }}>{user ? ROLE_LABEL[user.role] : ''}</span></span>
        </div>
        <button onClick={handleLogOut} style={{ color: '#9FB6AA' }}>Log out</button>
      </aside>
      <div className="main">
        <Outlet />
      </div>
    </div>
  )
}
