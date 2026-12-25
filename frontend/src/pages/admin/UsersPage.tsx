import { AdminRowActions } from '../../components/ui/AdminRowActions'
import { PopupClose } from '../../components/ui/PopupClose'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useLoaderData, useRevalidator, useSearchParams, type LoaderFunctionArgs } from 'react-router-dom'
import {
  createAdminUser, deleteAdminUser, editAdminUser, getAdminUser, listUsers,
  type AdminUser, type AdminUserFields, type AdminUserFilters,
} from '../../api/admin'
import { requireRole } from '../../auth/guard'
import { getCurrentUser } from '../../auth/session'
import { useFeedback } from '../../components/ui/Feedback'
import { ROLE_LABEL } from '../../utils/labels'
import { fmtDate, initials } from '../../utils/format'

const ROLES = ['camper', 'owner', 'admin'] as const
const STATUSES = ['active', 'suspended'] as const
const EMPTY_FIELDS: AdminUserFields = { name: '', email: '', phone: '', role: 'camper', status: 'active' }

export async function loader(args: LoaderFunctionArgs) {
  await requireRole('admin')(args)
  const params = new URL(args.request.url).searchParams
  const page = Number(params.get('page') || 1)
  const filters: AdminUserFilters = {
    q: params.get('q')?.trim().slice(0, 160),
    role: ROLES.find((role) => role === params.get('role')),
    status: STATUSES.find((status) => status === params.get('status')),
    page: Number.isInteger(page) && page >= 1 && page <= 100_000 ? page : 1,
  }
  const [result, current] = await Promise.all([listUsers(filters), getCurrentUser()])
  return { ...result, filters, currentId: current?.id }
}

function StatusBadge({ status }: { status: AdminUser['status'] }) {
  return <span className={status === 'active' ? 'bg ok' : 'bg er'}>{status === 'active' ? 'Active' : 'Suspended'}</span>
}

type Panel =
  | { kind: 'view'; user: AdminUser }
  | { kind: 'create' }
  | { kind: 'edit'; user: AdminUser }

function UserForm({ user, self, busy, onCancel, onSave }: {
  user?: AdminUser
  self: boolean
  busy: boolean
  onCancel: () => void
  onSave: (fields: AdminUserFields, password: string) => void
}) {
  const [fields, setFields] = useState<AdminUserFields>(user ?? EMPTY_FIELDS)
  const [password, setPassword] = useState('')
  const set = <K extends keyof AdminUserFields>(key: K, value: AdminUserFields[K]) => setFields((prev) => ({ ...prev, [key]: value }))

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    onSave({
      name: fields.name.trim(), email: fields.email.trim().toLowerCase(), phone: fields.phone.trim(),
      role: fields.role, status: fields.status,
    }, password)
  }

  return (
    <form className="col" style={{ gap: 14 }} onSubmit={save}>
      <label className="fld"><span className="lbl">Full name *</span><input className="inp" required maxLength={160} value={fields.name} onChange={(e) => set('name', e.target.value)} /></label>
      <label className="fld"><span className="lbl">Email *</span><input className="inp" type="email" required maxLength={254} value={fields.email} onChange={(e) => set('email', e.target.value)} /></label>
      {!user && <label className="fld"><span className="lbl">Initial password *</span><input className="inp" type="password" autoComplete="new-password" required minLength={8} maxLength={72} value={password} onChange={(e) => setPassword(e.target.value)} /></label>}
      <div className="grid g2">
        <label className="fld"><span className="lbl">Role</span><select className="inp" value={fields.role} disabled={self} onChange={(e) => set('role', e.target.value as AdminUser['role'])}>
          {ROLES.map((role) => <option key={role} value={role}>{ROLE_LABEL[role]}</option>)}
        </select></label>
        <label className="fld"><span className="lbl">Status</span><select className="inp" value={fields.status} disabled={self} onChange={(e) => set('status', e.target.value as AdminUser['status'])}>
          <option value="active">Active</option><option value="suspended">Suspended</option>
        </select></label>
      </div>
      <label className="fld"><span className="lbl">Phone</span><input className="inp" type="tel" maxLength={40} value={fields.phone} onChange={(e) => set('phone', e.target.value)} /></label>
      {self && <p className="mut">Your administrator role and status cannot be changed here.</p>}
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button type="button" className="btn" disabled={busy} onClick={onCancel}>Cancel</button>
        <button type="submit" className="btn p" disabled={busy}>{busy ? 'Saving…' : user ? 'Save changes' : 'Create user'}</button>
      </div>
    </form>
  )
}

export default function UsersPage() {
  const { users, total, matching, suspended, pageSize, filters, currentId } = useLoaderData<typeof loader>()
  const [, setParams] = useSearchParams()
  const revalidator = useRevalidator()
  const { confirm, toast } = useFeedback()
  const [panel, setPanel] = useState<Panel | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  const isOpen = panel !== null
  const totalPages = Math.max(1, Math.ceil(matching / pageSize))

  useEffect(() => {
    if (isOpen && dialog.current && !dialog.current.open) dialog.current.showModal()
  }, [isOpen])

  function closePanel() {
    dialog.current?.close()
    setPanel(null)
    setError('')
  }

  function changeFilters(next: AdminUserFilters) {
    const params = new URLSearchParams()
    if (next.q) params.set('q', next.q)
    if (next.role) params.set('role', next.role)
    if (next.status) params.set('status', next.status)
    if (next.page > 1) params.set('page', String(next.page))
    setParams(params)
  }

  function submitFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    changeFilters({
      q: String(data.get('q') ?? '').trim(),
      role: ROLES.find((role) => role === data.get('role')),
      status: STATUSES.find((status) => status === data.get('status')),
      page: 1,
    })
  }

  async function run(operation: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await operation()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not complete this user action.')
    } finally {
      setBusy(false)
    }
  }

  const openUser = (id: string, kind: 'view' | 'edit') => void run(async () => {
    setPanel({ kind, user: await getAdminUser(id) })
  })

  function save(fields: AdminUserFields, password: string) {
    if (!panel || panel.kind === 'view') return
    void run(async () => {
      if (panel.kind === 'create') await createAdminUser({ ...fields, password })
      else {
        const user = panel.user
        const changes = Object.fromEntries(Object.entries(fields).filter(([key, value]) =>
          value !== user[key as keyof AdminUserFields],
        )) as Partial<AdminUserFields>
        if (!Object.keys(changes).length) { closePanel(); return }
        await editAdminUser(user.id, changes)
      }
      closePanel()
      await revalidator.revalidate()
      toast(panel.kind === 'create' ? 'User created.' : 'User updated.')
    })
  }

  function confirmStatus(user: AdminUser) {
    const suspend = user.status === 'active'
    confirm({
      title: suspend ? `Suspend ${user.name}?` : `Activate ${user.name}?`,
      body: suspend ? 'This account will be blocked from signing in and using VietCamp.' : 'This account can sign in again.',
      ok: suspend ? 'Suspend' : 'Activate', danger: suspend,
      onConfirm: () => void run(async () => {
        await editAdminUser(user.id, { status: suspend ? 'suspended' : 'active' })
        await revalidator.revalidate()
        toast(suspend ? 'User suspended.' : 'User activated.')
      }),
    })
  }

  function confirmDelete(user: AdminUser) {
    confirm({
      title: `Delete ${user.name}?`,
      body: 'This permanently removes the account. Accounts with platform history can be suspended instead.',
      ok: 'Delete user', danger: true,
      onConfirm: () => void run(async () => {
        await deleteAdminUser(user.id)
        if (users.length === 1 && filters.page > 1) changeFilters({ ...filters, page: Math.min(totalPages, filters.page - 1) })
        else await revalidator.revalidate()
        toast('User deleted.')
      }),
    })
  }

  return (
    <div className="wrap">
      <header className="sec admin-directory-heading">
        <div>
          <h1>User management</h1>
          <p className="mut">Search accounts, review their roles and manage access to VietCamp.</p>
        </div>
        <button className="btn p" disabled={busy} onClick={() => { setError(''); setPanel({ kind: 'create' }) }}>Create user</button>
      </header>
      <div className="grid admin-directory-stats">
        {[
          ['Total accounts', total],
          ['Active', total - suspended],
          ['Suspended', suspended],
        ].map(([label, count]) => (
          <div key={label} className="card admin-directory-stat"><span className="mut">{label}</span><strong>{count}</strong></div>
        ))}
      </div>
      <form className="card admin-directory-filters" key={JSON.stringify(filters)} onSubmit={submitFilters}>
        <label className="fld admin-directory-search">
          <span className="lbl">Search users</span>
          <input className="inp" type="search" placeholder="Name, email or phone" name="q" maxLength={160} defaultValue={filters.q} />
        </label>
        <label className="fld">
          <span className="lbl">Role</span>
          <select className="inp" name="role" defaultValue={filters.role ?? ''}>
            <option value="">All roles</option>{ROLES.map((role) => <option key={role} value={role}>{ROLE_LABEL[role]}</option>)}
          </select>
        </label>
        <label className="fld">
          <span className="lbl">Account status</span>
          <select className="inp" name="status" defaultValue={filters.status ?? ''}>
            <option value="">All statuses</option><option value="active">Active</option><option value="suspended">Suspended</option>
          </select>
        </label>
        <div className="row" style={{ gap: 6 }}>
          <button className="btn s" type="submit" disabled={busy}>Search</button>
          <button className="btn s" type="button" disabled={busy} onClick={(e) => {
            e.currentTarget.form?.reset()
            changeFilters({ page: 1 })
          }}>Clear filters</button>
        </div>
      </form>
      {!panel && error && <p className="ermsg" role="alert">{error}</p>}
      <section className="card admin-directory-results" aria-label="User accounts">
        <div className="admin-directory-results-heading">
          <h2>Accounts</h2>
          <span className="mut" aria-live="polite">{matching} of {total} accounts</span>
        </div>
        {users.length > 0 ? (
          <div className="admin-directory-table-scroll" tabIndex={0} role="region" aria-label="User accounts table">
            <table className="tbl admin-directory-table">
              <thead><tr>
                <th scope="col">User</th><th scope="col">Role</th><th scope="col">Activity</th>
                <th scope="col">Status</th><th scope="col">Actions</th>
              </tr></thead>
              <tbody>{users.map((user) => (
                <tr key={user.id}>
                  <td><div className="admin-users-identity">
                    <span className="av" aria-hidden="true">{initials(user.name)}</span>
                    <div><strong>{user.name}</strong><div className="mut">{user.email}</div></div>
                  </div></td>
                  <td><span className="bg mu">{ROLE_LABEL[user.role]}</span></td>
                  <td>
                    <div>Joined <time dateTime={user.joined}>{fmtDate(user.joined)}</time></div>
                    <div className="mut">Last seen {user.lastSeen
                      ? <time dateTime={user.lastSeen} title={fmtDate(user.lastSeen, true)}>{fmtDate(user.lastSeen)}</time>
                      : '—'}</div>
                  </td>
                  <td><StatusBadge status={user.status} /></td>
                  <td><div className="admin-row-actions">
                    <button className="btn s" disabled={busy} onClick={() => openUser(user.id, 'view')}>View</button>
                    <AdminRowActions name={user.name}>
                      <button type="button" disabled={busy} onClick={() => openUser(user.id, 'edit')}>Edit user</button>
                      <button type="button" disabled={busy || user.id === currentId} onClick={() => confirmStatus(user)}>
                        {user.status === 'active' ? 'Suspend account' : 'Activate account'}
                      </button>
                      <button type="button" className="admin-action-danger" disabled={busy || user.id === currentId}
                        onClick={() => confirmDelete(user)}>Delete user</button>
                    </AdminRowActions>
                  </div></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        ) : <div className="empty"><h3>{filters.page > totalPages ? 'No users on this page' : 'No users match these filters'}</h3></div>}
        {(matching > pageSize || filters.page > 1) && (
          <div className="admin-directory-pagination">
            <span className="mut">{users.length > 0
              ? `Showing ${(filters.page - 1) * pageSize + 1}–${(filters.page - 1) * pageSize + users.length} of ${matching}`
              : `${matching} matching accounts`}</span>
            <div className="row" style={{ gap: 8 }}>
              <button type="button" className="btn s" disabled={filters.page <= 1 || busy}
                onClick={() => changeFilters({ ...filters, page: Math.min(totalPages, filters.page - 1) })}>Previous</button>
              <span className="mut">Page {filters.page} of {totalPages}</span>
              <button type="button" className="btn s" disabled={filters.page >= totalPages || busy}
                onClick={() => changeFilters({ ...filters, page: filters.page + 1 })}>Next</button>
            </div>
          </div>
        )}
      </section>
      {panel && <dialog ref={dialog} className="mod admin-user-dialog" aria-labelledby="admin-user-dialog-title" onCancel={(event) => {
        event.preventDefault()
        if (!busy) closePanel()
      }}>
        <div className="admin-dialog-header">
          <h3 id="admin-user-dialog-title">{panel.kind === 'view' ? 'User details' : panel.kind === 'edit' ? 'Edit user' : 'Create user'}</h3>
          <PopupClose label="Close user dialog" disabled={busy} onClick={closePanel} />
        </div>
        {error && <p className="ermsg" role="alert">{error}</p>}
        {panel.kind === 'view' ? <>
          <h4>{panel.user.name}</h4>
          <div className="kv" style={{ margin: '12px 0 18px' }}>
            <span className="k">Email</span><span>{panel.user.email}</span>
            <span className="k">Phone</span><span>{panel.user.phone || '—'}</span>
            <span className="k">Role</span><span>{ROLE_LABEL[panel.user.role]}</span>
            <span className="k">Status</span><span><StatusBadge status={panel.user.status} /></span>
            <span className="k">Registered</span><span>{fmtDate(panel.user.joined)}</span>
            <span className="k">Last seen</span><span>{panel.user.lastSeen ? fmtDate(panel.user.lastSeen, true) : '—'}</span>
          </div>
          <button className="btn p s" onClick={() => setPanel({ kind: 'edit', user: panel.user })}>Edit user</button>
        </> : <UserForm key={panel.kind === 'edit' ? panel.user.id : 'create'} user={panel.kind === 'edit' ? panel.user : undefined}
          self={panel.kind === 'edit' && panel.user.id === currentId} busy={busy} onCancel={closePanel} onSave={save} />}
      </dialog>}
    </div>
  )
}
