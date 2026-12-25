import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { login } from '../../auth/session'

type Role = 'camper' | 'owner' | 'admin'

const ROLE_CARDS: { role: Role; name: string; ab: string; note: string; dash: string; bg: string; fg: string }[] = [
  { role: 'camper', name: 'Camper', ab: 'CA', note: 'Discover campsites, send booking requests, review completed stays.', dash: 'Camper dashboard', bg: '#EFE3D4', fg: '#7A5230' },
  { role: 'owner', name: 'Campsite owner', ab: 'OW', note: 'Manage campsites, availability, booking requests and verification.', dash: 'Owner dashboard', bg: '#DCEBE2', fg: '#13412E' },
  { role: 'admin', name: 'Administrator', ab: 'AD', note: 'Manage users, listings, verification, reports and announcements.', dash: 'Admin dashboard', bg: '#DEEAF2', fg: '#1A587F' },
]

const HOME: Record<Role, string> = { camper: '/me', owner: '/owner', admin: '/admin' }

export default function LoginPage() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [role, setRole] = useState<Role | null>(null)
  const [form, setForm] = useState({ email: '', pw: '', remember: true, show: false })
  const [error, setError] = useState<string | null>(
    params.get('suspended') ? 'Your account has been suspended. Please contact an administrator.' : null,
  )
  const [busy, setBusy] = useState(false)
  const picked = ROLE_CARDS.find((c) => c.role === role)

  async function signIn(email: string, password: string) {
    setError(null)
    setBusy(true)
    try {
      const user = await login(email, password)
      navigate(params.get('next') || HOME[user.role])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not sign in.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="wrap" style={{ maxWidth: 980 }}>
      <div className="body" style={{ gap: 28, alignItems: 'stretch', marginTop: 18 }}>
        <div className="main" style={{ flex: '1 1 380px' }}>
          <div className="card pad24">
            <div className="crumb"><button onClick={() => navigate('/')}>Home</button><span className="sep">/</span><b>Log in</b></div>
            <h1 style={{ fontSize: 27 }}>{picked ? `${picked.name} login` : 'Log in to VietCamp'}</h1>
            <p className="lead" style={{ marginTop: 8 }}>{picked ? picked.note : 'Three account types, three different workspaces. Choose yours to continue.'}</p>
            <div className="grid g3" style={{ gap: 10, marginTop: 18 }}>
              {ROLE_CARDS.map((c) => (
                <button key={c.role} className={role === c.role ? 'rolecard on' : 'rolecard'} onClick={() => { setRole(c.role); setForm({ ...form, email: '', pw: '' }) }}>
                  <span className="ic2" style={{ background: c.bg, color: c.fg }}>{c.ab}</span>
                  <b style={{ fontSize: 14.5 }}>{c.name}</b>
                  <span className="mut">{c.note}</span>
                </button>
              ))}
            </div>
            <div className="hr"></div>
            {error && <div className="row" style={{ gap: 9, marginBottom: 10 }}><span className="bg er">{error}</span></div>}
            <div className="row" style={{ gap: 9 }}>
              <span className={picked ? 'bg ok' : 'bg wa'}>{picked ? `Signing in as ${picked.name}` : 'No account type selected'}</span>
              <span className="mut">{picked ? `You will land on the ${picked.dash.toLowerCase()}.` : 'Pick a card above first.'}</span>
            </div>
            <form
              className="col"
              style={{ gap: 14, marginTop: 16 }}
              onSubmit={(e) => {
                e.preventDefault()
                if (!busy) void signIn(form.email, form.pw)
              }}
            >
              <div className="fld"><span className="lbl">Email address *</span>
                <input className="inp" type="email" required placeholder="you@example.com" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              </div>
              <div className="fld"><span className="lbl">Password *</span>
                <div className="row" style={{ gap: 8 }}>
                  <input className="inp" type={form.show ? 'text' : 'password'} required placeholder="Your password" value={form.pw} onChange={(e) => setForm({ ...form, pw: e.target.value })} style={{ flex: 1 }} />
                  <button type="button" className="btn s" onClick={() => setForm({ ...form, show: !form.show })}>{form.show ? 'Hide' : 'Show'}</button>
                </div>
              </div>
              <div className="row">
                <label className="chk" style={{ border: 0, background: 'none', padding: 0 }}>
                  <input type="checkbox" checked={form.remember} onChange={(e) => setForm({ ...form, remember: e.target.checked })} /><span>Keep me signed in</span>
                </label>
                <button type="button" className="btn g s mla" style={{ marginLeft: 'auto' }} onClick={() => navigate('/forgot-password')}>Forgot password?</button>
              </div>
              <button className="btn p w" type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Log in'}</button>
              <p className="mut" style={{ textAlign: 'center' }}>New to VietCamp? <button type="button" className="btn g s" onClick={() => navigate('/register')}>Create an account</button></p>
            </form>
          </div>
        </div>
      </div>
    </div>
  )
}
