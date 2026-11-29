import { useState } from 'react'
import { useLoaderData, useNavigate, useRevalidator } from 'react-router-dom'
import { listOwnerCampsites, setCampsiteActive, confirmAllActive } from '../../api/owner'
import { ListingBadge, VerBadge } from '../../components/ui/Badges'
import { useFeedback } from '../../components/ui/Feedback'
import { fmtDate, vnd } from '../../utils/format'

export async function loader() {
  return listOwnerCampsites()
}

const PLACEHOLDER_HUE = '#2F5D3A'

export default function MyCampsitesPage() {
  const { sites, confirmedCount, lastConfirmed } = useLoaderData<typeof loader>()
  const navigate = useNavigate()
  const revalidator = useRevalidator()
  const { confirm, toast } = useFeedback()
  const [q, setQ] = useState('')
  const approved = sites.filter((s) => s.isVerified).length
  // Text match on already-loaded rows is display-only; the backend will own real search.
  const list = sites.filter((s) => !q || `${s.name} ${s.province} ${s.address}`.toLowerCase().includes(q.toLowerCase()))

  async function toggleActive(id: string, isActive: boolean) {
    try {
      await setCampsiteActive(id, isActive)
      revalidator.revalidate()
    } catch {
      toast('Could not update this campsite. Please try again.')
    }
  }

  async function doConfirmAllActive() {
    try {
      await confirmAllActive()
      revalidator.revalidate()
    } catch {
      toast('Could not confirm activity. Please try again.')
    }
  }

  return (
    <div className="wrap">
      <div className="sec">
        <div><h1 style={{ fontSize: 27 }}>My campsites</h1><p className="mut" style={{ marginTop: 6 }}>{sites.length} campsites · {approved} approved · {confirmedCount} confirmed bookings</p></div>
        <div className="row mla" style={{ marginLeft: 'auto' }}>
          <div className="fld" style={{ flex: '0 0 180px' }}><input className="inp" type="search" placeholder="Search my campsites" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          {sites.length === 0
            ? <button className="btn p" onClick={() => navigate('/owner/campsites/new')}>Create new campsite</button>
            : <span className="mut">Each owner account can have one campsite.</span>}
        </div>
      </div>
      <div className="tw">
        <table className="tbl">
          <thead><tr><th>Campsite</th><th>Location</th><th>Price / night</th><th>Capacity</th><th>Listing</th><th>Verification</th><th>Active</th><th>Actions</th></tr></thead>
          <tbody>
            {list.map((s) => (
              <tr key={s.id}>
                <td><div className="row" style={{ gap: 10 }}>
                  {s.coverPhotoUrl
                    ? <img src={s.coverPhotoUrl} alt="" style={{ width: 54, height: 40, borderRadius: 7, flex: '0 0 54px', objectFit: 'cover' }} />
                    : <span className="ph" style={{ background: PLACEHOLDER_HUE, width: 54, height: 40, borderRadius: 7, flex: '0 0 54px' }}></span>}
                  <span><b>{s.name}</b><div className="mut">{s.categoryLabel}</div></span></div></td>
                <td>{s.province}<div className="mut">{s.address}</div></td>
                <td><b>{vnd(s.basePriceVnd)}</b></td>
                <td>{s.maxCapacity} guests<div className="mut">{s.bookedTonight} booked tonight</div></td>
                <td><ListingBadge listing={s.listingStatus} /></td>
                <td><VerBadge ver={s.verificationStatus} /></td>
                <td><span className={s.isActive ? 'bg ok' : 'bg mu'}>{s.isActive ? 'Active' : 'Inactive'}</span></td>
                <td><div className="ac">
                  <button className="btn s" onClick={() => navigate(`/owner/campsites/${s.id}/edit`)}>Edit</button>
                  <button className="btn s" onClick={() => navigate(`/owner/campsites/${s.id}/view`)}>View</button>
                  <button className="btn s" onClick={() => navigate(`/owner/availability?site=${s.id}`)}>Calendar</button>
                  <button className="btn s" onClick={() => confirm(s.isActive
                    ? { title: `Deactivate ${s.name}?`, body: 'Campers will not be able to send new requests. Confirmed bookings are unaffected.', ok: 'Deactivate', danger: true, onConfirm: () => toggleActive(s.id, false) }
                    : { title: `Activate ${s.name}?`, body: 'The campsite becomes bookable again from today.', ok: 'Activate', onConfirm: () => toggleActive(s.id, true) })}>{s.isActive ? 'Deactivate' : 'Activate'}</button>
                </div></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {list.length === 0 && (
        <div className="card empty"><span className="ic">⛺</span><h3>No campsite matches that search</h3><button className="btn" onClick={() => setQ('')}>Clear search</button></div>
      )}
      <div className="card pad24" style={{ marginTop: 20, background: '#FDF6EA', borderColor: '#EBD3B0' }}>
        <div className="sec"><h3>Three-month activity confirmation</h3><span className="sub">Keeps your approved badge and map marker accurate</span></div>
        <div className="row">
          <p className="lead" style={{ flex: '1 1 320px' }}>{lastConfirmed ? `Last confirmed ${fmtDate(lastConfirmed)}.` : 'Not confirmed yet.'} Listed campsites not confirmed in the last three months lose the approved badge.</p>
          <button className="btn a" onClick={() => confirm({ title: 'Confirm all campsites are active?', body: 'Each listed campsite keeps its approved badge for another three months.', ok: 'Confirm', onConfirm: doConfirmAllActive })}>Confirm all campsites are active</button>
        </div>
      </div>
    </div>
  )
}
