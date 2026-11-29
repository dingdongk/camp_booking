import { useLoaderData, useNavigate, useRevalidator, useSearchParams, type LoaderFunctionArgs } from 'react-router-dom'
import { getCheckinDesk, ownerBookingAction } from '../../api/owner'
import { BookingBadge } from '../../components/ui/Badges'
import { useFeedback } from '../../components/ui/Feedback'
import type { BookingView } from '../../types/models'
import { addDays, fmtDate, initials } from '../../utils/format'

export async function loader({ request }: LoaderFunctionArgs) {
  const date = new URL(request.url).searchParams.get('date') ?? addDays(0)
  return await getCheckinDesk(date)
}

const step = (done: boolean, yes: string, no: string, pending = 'bg mu') => <span className={done ? 'bg ok' : pending} style={{ marginTop: 6 }}>{done ? yes : no}</span>

export default function CheckInPage() {
  const { date, arrivals, inHouse, departures } = useLoaderData<typeof loader>()
  const navigate = useNavigate()
  const revalidator = useRevalidator()
  const [, setParams] = useSearchParams()
  const { toast } = useFeedback()
  const all = [...arrivals, ...inHouse, ...departures]

  async function confirmCheckIn(id: string) {
    try {
      await ownerBookingAction(id, 'check-in')
      revalidator.revalidate()
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not check in this booking. Please try again.')
    }
  }

  function group(title: string, hint: string, bookings: BookingView[]) {
    if (bookings.length === 0) return null
    return (
      <div className="col" style={{ gap: 14 }}>
        <h3 style={{ marginTop: 10 }}>{title} ({bookings.length})</h3>
        {bookings.map((b) => (
          <div key={b.id} className="card pad24">
            <div className="sec" style={{ marginBottom: 10 }}>
              <div className="row" style={{ gap: 11 }}><span className="av">{initials(b.camper.name)}</span><div><b>{b.camper.name}</b><div className="mut">{b.site.name} · {b.ref} · {b.guests} guests</div></div></div>
              <div className="row mla" style={{ marginLeft: 'auto' }}><BookingBadge status={b.status} /><span className="mut">{fmtDate(b.from)} → {fmtDate(b.to)}</span></div>
            </div>
            <div className="grid g4" style={{ gap: 12 }}>
              <div className="card pad" style={{ boxShadow: 'none' }}><div className="mut">Camper arrival</div>{step(b.arrived, 'Confirmed', 'Waiting')}</div>
              <div className="card pad" style={{ boxShadow: 'none' }}><div className="mut">Owner check-in</div>{step(b.checkedIn, 'Checked in', 'Not yet')}</div>
              <div className="card pad" style={{ boxShadow: 'none' }}><div className="mut">Camper check-out</div>{step(b.checkedOut, 'Confirmed', 'Not yet')}</div>
              <div className="card pad" style={{ boxShadow: 'none' }}><div className="mut">Stay</div>{step(b.status === 'completed', 'Completed', 'In progress', 'bg in')}</div>
            </div>
            <div className="row" style={{ marginTop: 14, gap: 9 }}>
              <button className="btn s" onClick={() => navigate(`/owner/bookings/${b.id}`)}>Booking details</button>
              {b.actions.checkin && <button className="btn p s" onClick={() => confirmCheckIn(b.id)}>Confirm check-in</button>}
              {!b.arrived && b.status === 'confirmed' && <span className="mut">Waiting for the camper to confirm arrival.</span>}
              {b.checkedIn && !b.checkedOut && <span className="mut">{hint}</span>}
            </div>
          </div>
        ))}
      </div>
    )
  }

  return (
    <div className="wrap">
      <div className="sec">
        <div><h1 style={{ fontSize: 27 }}>Check-in &amp; check-out</h1><p className="mut" style={{ marginTop: 6 }}>{all.length} bookings around {fmtDate(date)}</p></div>
        <div className="row mla" style={{ marginLeft: 'auto' }}>
          <div className="fld" style={{ flex: '0 0 200px' }}><span className="lbl">Date</span>
            <input className="inp" type="date" value={date} onChange={(e) => setParams({ date: e.target.value }, { preventScrollReset: true })} />
          </div>
        </div>
      </div>
      <div className="grid g4" style={{ marginBottom: 20 }}>
        <div className="card stat"><span className="k">Arriving</span><span className="v">{arrivals.length}</span><span className="t">Confirmed for this date</span></div>
        <div className="card stat"><span className="k">Waiting for check-in</span><span className="v" style={{ color: 'var(--warn)' }}>{all.filter((b) => b.arrived && !b.checkedIn).length}</span><span className="t">Camper confirmed arrival</span></div>
        <div className="card stat"><span className="k">Currently on site</span><span className="v">{inHouse.length}</span><span className="t">Checked in</span></div>
        <div className="card stat"><span className="k">Leaving today</span><span className="v">{departures.length}</span><span className="t">Check-out date</span></div>
      </div>
      <div className="card pad24" style={{ marginBottom: 20 }}>
        <h3>How the flow works</h3>
        <div className="tl" style={{ marginTop: 14 }}>
          <div className="it dn"><span className="dot"></span><div><div className="tx"><b>1. Camper confirms arrival</b></div><div className="tm">From their booking details on the day of arrival.</div></div></div>
          <div className="it dn"><span className="dot"></span><div><div className="tx"><b>2. Owner confirms the check-in</b></div><div className="tm">You verify the camper is on site. The stay becomes active.</div></div></div>
          <div className="it dn"><span className="dot"></span><div><div className="tx"><b>3. Camper confirms check-out</b></div><div className="tm">After the stay. Capacity is released for the following nights.</div></div></div>
          <div className="it dn"><span className="dot"></span><div><div className="tx"><b>4. Stay completed — review unlocked</b></div><div className="tm">The camper can leave exactly one verified review for that booking.</div></div></div>
        </div>
      </div>
      {all.length > 0 ? (
        <div className="col" style={{ gap: 28 }}>
          {group('Arrivals', 'Waiting for the camper to confirm check-out.', arrivals)}
          {group('In-house', 'Waiting for the camper to confirm check-out.', inHouse)}
          {group('Departures', 'Waiting for the camper to confirm check-out.', departures)}
        </div>
      ) : (
        <div className="card empty"><span className="ic">⛺</span><h3>Nothing scheduled around this date</h3><p className="mut">Pick another date, or check your confirmed bookings.</p><button className="btn" onClick={() => navigate('/owner/bookings')}>Booking management</button></div>
      )}
    </div>
  )
}
