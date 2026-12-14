import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useLoaderData, useNavigate, useRevalidator, type LoaderFunctionArgs } from 'react-router-dom'
import {
  deleteAdminCampsite, editAdminCampsite, getAdminCampsite, listAllCampsites, setAdminCampsiteListing,
  type AdminCampsite, type AdminCampsiteFields,
} from '../../api/admin'
import { requireRole } from '../../auth/guard'
import { ListingBadge, VerBadge } from '../../components/ui/Badges'
import { useFeedback } from '../../components/ui/Feedback'
import { vnd } from '../../utils/format'

export async function loader(args: LoaderFunctionArgs) {
  await requireRole('admin')(args)
  return { sites: await listAllCampsites() }
}

const CAMPSITE_TOAST_DURATION_MS = 10_000
const DEFAULT_FILTERS = { q: '', lst: 'all', ver: 'all' }
const CATEGORIES = {
  forest_mountain: 'Forest / Mountain',
  beachfront: 'Beachfront',
  lakeside: 'Lakeside',
  glamping: 'Glamping',
  family_friendly: 'Family friendly',
} satisfies Record<AdminCampsiteFields['cat'], string>

function CampsiteEditor({ site, busy, onCancel, onSave }: {
  site: AdminCampsite
  busy: boolean
  onCancel: () => void
  onSave: (fields: Partial<AdminCampsiteFields>) => void
}) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const read = (key: string) => String(data.get(key) ?? '').trim()
    const fields: AdminCampsiteFields = {
      name: read('name'), prov: read('prov'), addr: read('addr'), district: read('district'), desc: read('desc'),
      cat: read('cat') as AdminCampsiteFields['cat'], price: Number(read('price')), cap: Number(read('cap')),
      lat: Number(read('lat')), lng: Number(read('lng')),
    }
    const changes = Object.fromEntries(Object.entries(fields).filter(([key, value]) =>
      value !== site[key as keyof AdminCampsiteFields],
    )) as Partial<AdminCampsiteFields>
    if (!Object.keys(changes).length) onCancel()
    else onSave(changes)
  }

  return (
    <form className="col" style={{ gap: 14 }} onSubmit={submit}>
      <div className="grid g2">
        <label className="fld"><span className="lbl">Name</span><input className="inp" name="name" defaultValue={site.name} required maxLength={200} /></label>
        <label className="fld"><span className="lbl">Province</span><input className="inp" name="prov" defaultValue={site.prov} required maxLength={120} /></label>
        <label className="fld"><span className="lbl">Address</span><input className="inp" name="addr" defaultValue={site.addr} required maxLength={500} /></label>
        <label className="fld"><span className="lbl">District</span><input className="inp" name="district" defaultValue={site.district} maxLength={120} /></label>
        <label className="fld"><span className="lbl">Latitude</span><input className="inp" type="number" name="lat" defaultValue={site.lat} min={-90} max={90} step="any" required /></label>
        <label className="fld"><span className="lbl">Longitude</span><input className="inp" type="number" name="lng" defaultValue={site.lng} min={-180} max={180} step="any" required /></label>
        <label className="fld"><span className="lbl">Nightly price (VND)</span><input className="inp" type="number" name="price" defaultValue={site.price} min={0} max={2147483647} required /></label>
        <label className="fld"><span className="lbl">Capacity</span><input className="inp" type="number" name="cap" defaultValue={site.cap} min={1} max={2147483647} required /></label>
        <label className="fld"><span className="lbl">Category</span><select className="inp" name="cat" defaultValue={site.cat}>
          {Object.entries(CATEGORIES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select></label>
      </div>
      <label className="fld"><span className="lbl">Description</span><textarea className="inp" name="desc" defaultValue={site.desc} rows={3} maxLength={10000} /></label>
      <div className="row">
        <button className="btn p s" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
        <button className="btn s" type="button" disabled={busy} onClick={onCancel}>Cancel</button>
      </div>
    </form>
  )
}

export default function AdminCampsitesPage() {
  const { sites } = useLoaderData<typeof loader>()
  const navigate = useNavigate()
  const revalidator = useRevalidator()
  const { confirm, toast } = useFeedback()
  const [filters, setFilters] = useState(DEFAULT_FILTERS)
  const [detail, setDetail] = useState<AdminCampsite | null>(null)
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  const hasDetail = detail !== null

  useEffect(() => {
    if (hasDetail && dialog.current && !dialog.current.open) dialog.current.showModal()
  }, [hasDetail])

  function closeDetail() {
    dialog.current?.close()
    setDetail(null)
    setEditing(false)
    setError('')
  }
  const query = filters.q.trim().toLowerCase()
  const list = sites.filter((s) => (!query || `${s.name} ${s.owner} ${s.prov}`.toLowerCase().includes(query))
    && (filters.lst === 'all' || s.listing === filters.lst) && (filters.ver === 'all' || s.ver === filters.ver))

  async function run(operation: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await operation()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not complete this campsite action.')
    } finally {
      setBusy(false)
    }
  }

  const openDetail = (site: AdminCampsite, edit = false) => void run(async () => {
    setDetail(await getAdminCampsite(site.id))
    setEditing(edit)
  })

  function confirmListing(site: AdminCampsite) {
    const listing = site.listing === 'listed' ? 'hidden' : 'listed'
    confirm({
      title: listing === 'hidden' ? `Hide ${site.name}?` : `List ${site.name}?`,
      body: listing === 'hidden' ? 'The campsite will be removed from public discovery.' : 'The campsite will be visible in public discovery.',
      ok: listing === 'hidden' ? 'Hide listing' : 'List campsite',
      danger: listing === 'hidden',
      onConfirm: () => void run(async () => {
        await setAdminCampsiteListing(site.id, listing)
        if (detail?.id === site.id) setDetail({ ...detail, listing })
        await revalidator.revalidate()
        toast(listing === 'hidden' ? 'Campsite hidden.' : 'Campsite listed.', CAMPSITE_TOAST_DURATION_MS)
      }),
    })
  }

  function confirmDelete(site: AdminCampsite) {
    confirm({
      title: `Delete ${site.name}?`, body: 'This permanently removes the listing and its associated records.',
      ok: 'Delete campsite', danger: true,
      onConfirm: () => void run(async () => {
        await deleteAdminCampsite(site.id)
        if (detail?.id === site.id) { setDetail(null); setEditing(false) }
        await revalidator.revalidate()
        toast('Campsite deleted.', CAMPSITE_TOAST_DURATION_MS)
      }),
    })
  }

  return (
    <div className="wrap">
      <div className="sec">
        <div><h1 style={{ fontSize: 27 }}>Campsite management</h1>
          <p className="mut" style={{ marginTop: 6 }}>{sites.length} campsites · {sites.filter((s) => s.ver === 'approved').length} approved · {sites.filter((s) => s.listing === 'hidden').length} hidden</p></div>
        <div className="row mla" style={{ marginLeft: 'auto' }}>
          <input className="inp" aria-label="Search campsites" type="search" placeholder="Campsite, owner or province" value={filters.q} onChange={(e) => setFilters({ ...filters, q: e.target.value })} />
          <select className="inp" aria-label="Listing status" value={filters.lst} onChange={(e) => setFilters({ ...filters, lst: e.target.value })}>
            <option value="all">All listings</option><option value="listed">Listed</option><option value="draft">Draft</option><option value="hidden">Hidden</option>
          </select>
          <select className="inp" aria-label="Verification status" value={filters.ver} onChange={(e) => setFilters({ ...filters, ver: e.target.value })}>
            <option value="all">All verification</option><option value="approved">Approved</option><option value="pending">Pending</option><option value="rejected">Rejected</option><option value="none">Not submitted</option>
          </select>
          <button className="btn s" onClick={() => setFilters(DEFAULT_FILTERS)}>Clear filters</button>
        </div>
      </div>
      {!detail && error && <p className="ermsg" role="alert">{error}</p>}
      {detail && (
        <dialog ref={dialog} className={editing ? 'mod campsite-dialog wide' : 'mod campsite-dialog campsite-dialog-view'} aria-labelledby="campsite-dialog-title" onCancel={(event) => {
          event.preventDefault()
          if (!busy) closeDetail()
        }}>
          <div className="admin-dialog-header">
            <h3 id="campsite-dialog-title">{editing ? `Edit ${detail.name}` : detail.name}</h3>
            <button type="button" className="admin-dialog-close" aria-label="Close campsite details" disabled={busy} onClick={closeDetail}><span aria-hidden="true">×</span></button>
          </div>
          {error && <p className="ermsg" role="alert">{error}</p>}
          {editing ? <CampsiteEditor key={detail.id} site={detail} busy={busy} onCancel={() => setEditing(false)} onSave={(fields) => void run(async () => {
            await editAdminCampsite(detail.id, fields)
            closeDetail()
            await revalidator.revalidate()
            toast('Campsite updated.', CAMPSITE_TOAST_DURATION_MS)
          })} /> : (
            <>
              <div className="kv">
                <span className="k">Owner</span><span>{detail.owner}</span>
                <span className="k">Location</span><span>{[detail.addr, detail.district, detail.prov].filter(Boolean).join(', ')}</span>
                <span className="k">Coordinates</span><span>{detail.lat}, {detail.lng}</span>
                <span className="k">Category</span><span>{CATEGORIES[detail.cat]}</span>
                <span className="k">Nightly price</span><span>{vnd(detail.price)}</span>
                <span className="k">Capacity</span><span>{detail.cap} guests</span>
                <span className="k">Listing</span><span><ListingBadge listing={detail.listing} /></span>
                <span className="k">Verification</span><span><VerBadge ver={detail.ver} /></span>
                <span className="k">Description</span><span>{detail.desc || 'No description.'}</span>
              </div>
              <div className="row" style={{ marginTop: 18 }}><button className="btn p s" disabled={busy} onClick={() => setEditing(true)}>Edit campsite</button></div>
            </>
          )}
        </dialog>
      )}
      {list.length ? (
        <div className="tw">
          <table className="tbl">
            <thead><tr><th>Campsite</th><th>Owner</th><th>Location</th><th>Price</th><th>Capacity</th><th>Listing</th><th>Verification</th><th>Actions</th></tr></thead>
            <tbody>
              {list.map((s) => (
                <tr key={s.id}>
                  <td><b>{s.name}</b><div className="mut">★ {s.rating.toFixed(1)} · {s.nrev} reviews</div></td>
                  <td>{s.owner}</td><td>{s.prov}<div className="mut">{s.addr}</div></td>
                  <td>{vnd(s.price)}</td><td>{s.cap}</td>
                  <td><ListingBadge listing={s.listing} /></td><td><VerBadge ver={s.ver} /></td>
                  <td><div className="ac">
                    <button className="btn s" disabled={busy} onClick={() => openDetail(s)}>View</button>
                    <button className="btn s" disabled={busy} onClick={() => openDetail(s, true)}>Edit</button>
                    <button className="btn s" disabled={busy} onClick={() => confirmListing(s)}>{s.listing === 'listed' ? 'Hide' : 'List'}</button>
                    <button className="btn s" onClick={() => navigate('/admin/verification')}>Verification</button>
                    <button className="btn d s" disabled={busy || s.hasBookings} title={s.hasBookings ? 'Booking history exists. Hide the listing instead.' : undefined} onClick={() => confirmDelete(s)}>Delete</button>
                  </div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <div className="card empty"><span className="ic">⛺</span><h3>{sites.length ? 'No campsite matches these filters' : 'No campsites yet'}</h3></div>}
    </div>
  )
}
