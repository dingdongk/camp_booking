import { AdminRowActions } from '../../components/ui/AdminRowActions'
import { AdminDetailDialog } from '../../components/ui/AdminDetailDialog'
import { useState } from 'react'
import { useLoaderData, useRevalidator } from 'react-router-dom'
import { ANNOUNCEMENT_AUDIENCES, deleteAnnouncement, listAnnouncements, saveAnnouncement, setAnnouncementStatus } from '../../api/announcements'
import { useFeedback } from '../../components/ui/Feedback'
import type { Announcement } from '../../types/models'
import { fmtDate } from '../../utils/format'

export async function loader() {
  return { announcements: await listAnnouncements() }
}

const STATUS: Record<Announcement['status'], [string, string]> = { published: ['bg ok', 'Published'], draft: ['bg mu', 'Draft'] }
const EMPTY = { id: null as string | null, title: '', audience: 'all' as Announcement['audience'], body: '' }

export default function AnnouncementsPage() {
  const { announcements } = useLoaderData<typeof loader>()
  const { toast, confirm } = useFeedback()
  const revalidator = useRevalidator()
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState(EMPTY)
  const [prevId, setPrevId] = useState<string | null>(null)
  const [panel, setPanel] = useState<'editor' | 'draft' | 'saved' | null>(null)
  const [formError, setFormError] = useState('')
  const prev = panel === 'draft'
    ? { ...form, status: 'draft' as const, date: null }
    : panel === 'saved' ? announcements.find((a) => a.id === prevId) : undefined
  const canSave = form.title.trim().length > 0 && form.body.trim().length > 0

  function clearForm() {
    setForm(EMPTY)
    setFormError('')
  }

  function createAnnouncement() {
    clearForm()
    setPanel('editor')
  }

  async function run(action: () => Promise<unknown>, message: string, editing = false) {
    if (busy) return
    setBusy(true)
    setFormError('')
    try {
      await action()
      await revalidator.revalidate()
      toast(message)
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'Could not update the announcement.'
      if (editing) setFormError(detail)
      else toast(detail)
    } finally {
      setBusy(false)
    }
  }

  function save(status: Announcement['status']) {
    if (!canSave) return
    void run(async () => {
      const { id, ...input } = form
      await saveAnnouncement(id, { ...input, status })
      clearForm()
      setPanel(null)
    }, status === 'draft' ? 'Draft saved.' : 'Announcement published.', true)
  }

  function remove(item: Announcement) {
    confirm({
      title: 'Delete this announcement?',
      body: `“${item.title}” will be permanently removed.`,
      ok: 'Delete',
      danger: true,
      onConfirm: () => void run(async () => {
        await deleteAnnouncement(item.id)
        if (form.id === item.id) clearForm()
      }, 'Announcement deleted.'),
    })
  }

  return (
    <div className="wrap">
      <div className="sec">
        <div><h1 style={{ fontSize: 27 }}>Announcements</h1><p className="mut" style={{ marginTop: 6 }}>{announcements.length} announcements · {announcements.filter((a) => a.status === 'published').length} published</p></div>
        <button className="btn p mla" style={{ marginLeft: 'auto' }} aria-haspopup="dialog" disabled={busy} onClick={createAnnouncement}>Create announcement</button>
      </div>
      <section className="card admin-directory-results" aria-label="Announcement listings">
        <div className="admin-directory-results-heading">
          <h2>Listings</h2>
          <span className="mut" aria-live="polite">{announcements.length} of {announcements.length} {announcements.length === 1 ? 'announcement' : 'announcements'}</span>
        </div>
        {announcements.length > 0 ? (
          <div className="admin-directory-table-scroll" tabIndex={0} role="region" aria-label="Announcement listings table">
            <table className="tbl admin-directory-table">
              <thead><tr><th scope="col">Title</th><th scope="col">Audience</th><th scope="col">Created</th><th scope="col">Status</th><th scope="col">Actions</th></tr></thead>
              <tbody>
                {announcements.map((announcement) => {
                  const summary = announcement.body.split('\n')[0]
                  return (
                    <tr key={announcement.id}>
                      <td><strong>{announcement.title}</strong>{summary && <div className="mut">{summary.length > 70 ? `${summary.slice(0, 70)}…` : summary}</div>}</td>
                      <td>{ANNOUNCEMENT_AUDIENCES[announcement.audience]}</td>
                      <td><time dateTime={announcement.date}>{fmtDate(announcement.date)}</time></td>
                      <td><div className="admin-directory-status"><span className={STATUS[announcement.status][0]}>{STATUS[announcement.status][1]}</span></div></td>
                      <td>
                        <div className="admin-row-actions">
                          <button className="btn s" aria-haspopup="dialog" disabled={busy} onClick={() => { setPrevId(announcement.id); setPanel('saved') }}>View</button>
                          <AdminRowActions name={announcement.title}>
                            <button type="button" disabled={busy} aria-haspopup="dialog" onClick={() => {
                              setForm({ id: announcement.id, title: announcement.title, audience: announcement.audience, body: announcement.body })
                              setFormError('')
                              setPanel('editor')
                            }}>Edit announcement</button>
                            <button type="button" disabled={busy} onClick={() => {
                              const status = announcement.status === 'published' ? 'draft' : 'published'
                              void run(() => setAnnouncementStatus(announcement.id, status), status === 'draft' ? 'Announcement unpublished.' : 'Announcement published.')
                            }}>{announcement.status === 'published' ? 'Unpublish' : 'Publish'}</button>
                            <button type="button" className="admin-action-danger" disabled={busy} onClick={() => remove(announcement)}>Delete announcement</button>
                          </AdminRowActions>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty"><h3>No announcements yet</h3><button className="btn p" aria-haspopup="dialog" disabled={busy} onClick={createAnnouncement}>Create the first one</button></div>
        )}
      </section>
      {(panel === 'editor' || prev) && (
        <AdminDetailDialog
          label={prev ? 'Announcement preview' : undefined}
          title={prev ? prev.title : form.id ? 'Edit announcement' : 'Create announcement'}
          subtitle={prev ? ANNOUNCEMENT_AUDIENCES[prev.audience] : undefined}
          busy={busy} onClose={() => setPanel(null)}
        >
          {prev ? (
            <>
              <section className="admin-detail-section">
                <dl className="admin-detail-meta">
                  <div><dt>Status</dt><dd><span className={STATUS[prev.status][0]}>{STATUS[prev.status][1]}</span></dd></div>
                  {prev.date && <div><dt>Created</dt><dd>{fmtDate(prev.date)}</dd></div>}
                </dl>
              </section>
              <section className="admin-detail-section">
                <h4>Content</h4>
                <p className="admin-detail-text">{prev.body}</p>
              </section>
              {panel === 'draft' && (
                <footer className="admin-detail-section admin-detail-footer">
                  <button className="btn s" onClick={() => setPanel('editor')}>Back to editor</button>
                </footer>
              )}
            </>
          ) : (
            <>
              {formError && <p className="ermsg admin-detail-error" role="alert">{formError}</p>}
              <section className="admin-detail-section col announcement-editor">
                <label className="fld"><span className="lbl">Title *</span><input className="inp" type="text" maxLength={150} value={form.title} disabled={busy} onChange={(e) => setForm({ ...form, title: e.target.value })} /></label>
                <label className="fld"><span className="lbl">Audience</span>
                  <select className="inp" value={form.audience} disabled={busy} onChange={(e) => setForm({ ...form, audience: e.target.value as Announcement['audience'] })}>
                    {Object.entries(ANNOUNCEMENT_AUDIENCES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </label>
                <label className="fld"><span className="lbl">Content *</span>
                  <textarea className="inp" rows={6} maxLength={5000} value={form.body} disabled={busy} onChange={(e) => setForm({ ...form, body: e.target.value })} />
                </label>
              </section>
              <footer className="admin-detail-section admin-detail-footer">
                <div className="row admin-detail-actions">
                  <button className="btn p" disabled={busy || !canSave} onClick={() => save('published')}>{form.id ? 'Save and publish' : 'Publish'}</button>
                  <button className="btn" disabled={busy || !canSave} onClick={() => save('draft')}>Save as draft</button>
                  <button className="btn s" disabled={busy || !canSave} onClick={() => setPanel('draft')}>Preview draft</button>
                  <button className="btn g" disabled={busy} onClick={clearForm}>Clear</button>
                </div>
              </footer>
            </>
          )}
        </AdminDetailDialog>
      )}
    </div>
  )
}
