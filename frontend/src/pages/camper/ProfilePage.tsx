import { useRef, useState, type ChangeEvent } from 'react'
import { useLoaderData } from 'react-router-dom'
import { changePassword, getCamperProfile, saveCamperAvatar, saveCamperPreferences, saveCamperProfile, type CamperProfileInput } from '../../api/profile'
import { updateSessionAvatar, updateSessionName, useSession } from '../../auth/session'
import { AccountAvatar } from '../../components/ui/AccountAvatar'
import { PasswordField } from '../../components/ui/PasswordField'
import { useFeedback } from '../../components/ui/Feedback'
import { fmtDate } from '../../utils/format'

export async function loader() {
  return getCamperProfile()
}

const AVATAR_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const AVATAR_MAX_BYTES = 4 * 1024 * 1024

const TABS = [['info', 'Personal information'], ['security', 'Account & password'], ['notif', 'Notifications']] as const
const NOTIFS = [
  ['Booking status changes', 'When an owner accepts, rejects or cancels'],
  ['Owner messages', 'Notes an owner adds to your booking'],
  ['Review reminders', 'When a completed stay can be reviewed'],
  ['New campsites near me', 'When a campsite opens in a region you saved'],
  ['Platform announcements', 'Safety notices and product updates'],
]

export default function ProfilePage() {
  const profile = useLoaderData<typeof loader>()
  const { toast } = useFeedback()
  const user = useSession()
  const avatarInput = useRef<HTMLInputElement>(null)
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('info')
  const [saved, setSaved] = useState(profile)
  const [pf, setPf] = useState(profile)
  const [notifications, setNotifications] = useState(profile.notifications)
  const [busy, setBusy] = useState(false)
  const [pw, setPw] = useState({ old: '', next: '', next2: '' })
  const set = (k: keyof CamperProfileInput) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setPf({ ...pf, [k]: e.target.value })
  const toggle = (label: string) => setNotifications((current) =>
    current.includes(label) ? current.filter((value) => value !== label) : [...current, label],
  )

  async function run(action: () => Promise<void>, message: string) {
    if (busy) return
    setBusy(true)
    try {
      await action()
      toast(message)
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Could not save your changes.')
    } finally {
      setBusy(false)
    }
  }

  function changeAvatar(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file || !user) return
    if (!AVATAR_TYPES.includes(file.type) || file.size > AVATAR_MAX_BYTES) {
      toast('Choose a JPG, PNG or WebP photo of 4 MB or less.')
      return
    }

    void run(async () => {
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '')
        reader.onerror = () => reject(new Error('Could not read your photo.'))
        reader.readAsDataURL(file)
      })
      const { avatarUrl } = await saveCamperAvatar(data)
      updateSessionAvatar(user.id, avatarUrl)
    }, 'Profile photo updated.')
  }

  function saveInfo() {
    if (!pf.name.trim()) {
      toast('Please enter your full name.')
      return
    }
    void run(async () => {
      const { name, dob, phone, city, bio } = pf
      const updated = await saveCamperProfile({ name, dob, phone, city, bio })
      setSaved(updated)
      setPf(updated)
      updateSessionName(updated.name)
    }, 'Profile saved.')
  }

  function savePreferences() {
    void run(async () => {
      const updated = await saveCamperPreferences(notifications)
      setNotifications(updated.notifications)
    }, 'Notification preferences saved.')
  }

  function savePassword() {
    if (!pw.old || pw.next.length < 8 || pw.next !== pw.next2) {
      toast('Enter your current password and confirm a new password of at least 8 characters.')
      return
    }
    void run(async () => {
      await changePassword(pw.old, pw.next)
      setPw({ old: '', next: '', next2: '' })
    }, 'Password updated.')
  }

  return (
    <div className="wrap" style={{ maxWidth: 1000 }}>
      <h1 style={{ fontSize: 27 }}>Profile &amp; settings</h1>
      <p className="mut" style={{ marginTop: 6 }}>Keep your contact details current — owners use them to reach you about a booking.</p>
      <div className="tabs" style={{ marginTop: 18 }}>
        {TABS.map(([key, label]) => <button key={key} className={tab === key ? 'on' : ''} onClick={() => setTab(key)}>{label}</button>)}
      </div>

      {tab === 'info' && (
        <div className="body" style={{ gap: 22, alignItems: 'flex-start' }}>
          <aside style={{ flex: '0 0 280px' }}>
            <div className="card pad24" style={{ textAlign: 'center' }}>
              <AccountAvatar name={pf.name} url={user?.avatarUrl} className="av" style={{ width: 88, height: 88, fontSize: 28, margin: '0 auto' }} />
              <h4 style={{ marginTop: 12 }}>{pf.name}</h4>
              <p className="mut">Camper since {fmtDate(saved.since)}</p>
              <input ref={avatarInput} type="file" accept={AVATAR_TYPES.join(',')} onChange={changeAvatar} hidden />
              <button type="button" className="btn s" style={{ marginTop: 12 }} disabled={busy} onClick={() => avatarInput.current?.click()}>Change photo</button>
              <p className="mut" style={{ marginTop: 8 }}>JPG, PNG or WebP, up to 4 MB.</p>
            </div>
          </aside>
          <div className="main" style={{ flex: '999 1 420px' }}>
            <div className="card pad24">
              <h3>Personal information</h3>
              <div className="col" style={{ gap: 14, marginTop: 14 }}>
                <div className="row" style={{ gap: 14 }}>
                  <div className="fld" style={{ flex: 1 }}><span className="lbl">Full name *</span><input className="inp" type="text" value={pf.name} onChange={set('name')} /></div>
                  <div className="fld" style={{ flex: 1 }}><span className="lbl">Date of birth</span><input className="inp" type="date" value={pf.dob} onChange={set('dob')} /></div>
                </div>
                <div className="row" style={{ gap: 14 }}>
                  <div className="fld" style={{ flex: 1 }}><span className="lbl">Login email</span><input className="inp" type="email" value={saved.email} readOnly /></div>
                  <div className="fld" style={{ flex: 1 }}><span className="lbl">Phone</span><input className="inp" type="tel" value={pf.phone} onChange={set('phone')} /></div>
                </div>
                <div className="fld"><span className="lbl">City / province</span><input className="inp" type="text" value={pf.city} onChange={set('city')} /></div>
                <div className="fld"><span className="lbl">About me</span><textarea className="inp" value={pf.bio} onChange={set('bio')}></textarea></div>
                <div className="row"><button className="btn p" disabled={busy} onClick={saveInfo}>Save changes</button><button className="btn g" disabled={busy} onClick={() => setPf(saved)}>Discard</button></div>
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'security' && (
        <div className="card pad24" style={{ maxWidth: 560 }}>
          <h3>Change password</h3>
          <div className="col" style={{ gap: 14, marginTop: 14 }}>
            <PasswordField label="Current password" value={pw.old} autoComplete="current-password" onChange={(value) => setPw({ ...pw, old: value })} />
            <PasswordField label="New password" value={pw.next} autoComplete="new-password" onChange={(value) => setPw({ ...pw, next: value })} hint="At least 8 characters" />
            <PasswordField label="Confirm new password" value={pw.next2} autoComplete="new-password" onChange={(value) => setPw({ ...pw, next2: value })} />
            <button className="btn p" disabled={busy} onClick={savePassword}>Update password</button>
          </div>
          <div className="hr"></div>
          <h3>Account</h3>
          <div className="kv" style={{ marginTop: 12 }}>
            <span className="k">Account status</span><span><span className="bg ok">Active</span></span>
            <span className="k">Role</span><span>Camper</span>
            <span className="k">Member since</span><span>{fmtDate(saved.since)}</span>
          </div>
        </div>
      )}

      {tab === 'notif' && (
        <div className="card pad24" style={{ maxWidth: 620 }}>
          <h3>Notification preferences</h3>
          <p className="mut" style={{ marginTop: 6 }}>Choose what VietCamp tells you about.</p>
          <div className="col" style={{ gap: 10, marginTop: 14 }}>
            {NOTIFS.map(([label, note]) => (
              <label key={label} className="chk" style={{ padding: '12px 14px' }}>
                <input type="checkbox" disabled={busy} checked={notifications.includes(label)} onChange={() => toggle(label)} />
                <span><b>{label}</b><br /><span className="mut">{note}</span></span>
              </label>
            ))}
          </div>
          <div className="row" style={{ marginTop: 16 }}><button className="btn p" disabled={busy} onClick={savePreferences}>Save preferences</button></div>
        </div>
      )}
    </div>
  )
}
