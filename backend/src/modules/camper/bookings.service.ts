import { asUser } from '../../db/tx.js'
import { httpError } from '../../utils/errors.js'
import { release } from '../bookings/capacity.js'
import {
  assertStatusChange,
  HOLDS_CAPACITY,
  nightsBetween,
  vnToday,
  type BookingStatus,
} from '../bookings/rules.js'

type CamperBookingRow = {
  id: string
  ref: string
  campsite_id: string
  camper_id: string
  check_in: string
  check_out: string
  guests: number
  total_price_vnd: number
  status: BookingStatus
  created_at: Date
  decided_at: Date | null
  arrival_window: string | null
  gear: string | null
  note: string | null
  arrived_at: Date | null
  checked_in_at: Date | null
  checked_out_at: Date | null
  rejection_reason: string | null
  cancel_reason: string | null
  site_name: string
  site_addr: string
  site_prov: string
  site_price: number
  site_cap: number
  site_ver: string
  site_rating: number
  owner_name: string
  owner_phone: string | null
  reviewed: boolean
}

const SELECT = `
  select b.id, b.ref, b.campsite_id, b.camper_id,
         b.check_in::text as check_in, b.check_out::text as check_out,
         b.guests, b.total_price_vnd, b.status, b.created_at, b.decided_at,
         b.arrival_window, b.gear, b.note, b.arrived_at, b.checked_in_at,
         b.checked_out_at, b.rejection_reason, b.cancel_reason,
         c.name as site_name, c.address as site_addr, c.province as site_prov,
         c.base_price_vnd as site_price, c.max_capacity as site_cap,
         coalesce(v.status::text, 'none') as site_ver,
         coalesce(r.avg_rating, 0)::float as site_rating,
         coalesce(op.business_name, p_owner.full_name, 'Campsite owner') as owner_name,
         p_owner.phone as owner_phone,
         exists(select 1 from reviews rv where rv.booking_id = b.id) as reviewed
    from bookings b
    join campsites c on c.id = b.campsite_id
    left join profiles p_owner on p_owner.id = c.owner_id
    left join owner_profiles op on op.user_id = c.owner_id
    left join lateral (
      select vr.status
        from verification_requests vr
       where vr.campsite_id = c.id
       order by vr.created_at desc
       limit 1
    ) v on true
    left join campsite_rating_stats r on r.campsite_id = c.id
`

function camperActions(status: BookingStatus) {
  return {
    cancel: status === 'pending' || status === 'confirmed',
    arrive: false,
    checkout: false,
    review: status === 'completed',
    rebook: false,
    checkin: false,
    complete: false,
  }
}

function toCamperBookingView(r: CamperBookingRow) {
  return {
    id: r.id,
    ref: r.ref,
    siteId: r.campsite_id,
    camperId: r.camper_id,
    from: r.check_in,
    to: r.check_out,
    guests: r.guests,
    status: r.status,
    created: r.created_at.toISOString().slice(0, 10),
    arrival: r.arrival_window ?? '',
    gear: r.gear ?? '',
    note: r.note ?? '',
    arrived: r.arrived_at !== null,
    checkedIn: r.checked_in_at !== null,
    checkedOut: r.checked_out_at !== null,
    reviewed: r.reviewed,
    reason: r.rejection_reason ?? r.cancel_reason ?? undefined,
    site: {
      id: r.campsite_id,
      name: r.site_name,
      addr: r.site_addr,
      prov: r.site_prov,
      hue: '#2F5D3A',
      ver: r.site_ver,
      owner: r.owner_name,
      price: r.site_price,
      cap: r.site_cap,
      rating: r.site_rating,
    },
    ownerPhone: r.owner_phone ?? '',
    camper: {
      id: r.camper_id,
      name: '',
      phone: '',
      email: '',
      completedStays: 0,
    },
    nights: nightsBetween(r.check_in, r.check_out),
    total: r.total_price_vnd,
    actions: camperActions(r.status),
  }
}

export async function listMyBookings(camperId: string) {
  return asUser(camperId, async (client) => {
    const { rows } = await client.query<CamperBookingRow>(
      `${SELECT}
        where b.camper_id = $1
        order by b.created_at desc`,
      [camperId],
    )

    return rows.map(toCamperBookingView)
  })
}

function buildTimeline(r: CamperBookingRow) {
  const fmt = (d: Date | null) => d ? d.toISOString().slice(0, 10) : ''

  const steps: {
    title: string
    note: string
    state: 'done' | 'current' | 'todo'
  }[] = [
    { title: 'Request sent', note: fmt(r.created_at), state: 'done' },
  ]

  if (r.status === 'rejected') {
    steps.push({ title: 'Rejected', note: r.rejection_reason ?? '', state: 'done' })
    return steps
  }

  if (r.status === 'cancelled') {
    steps.push({ title: 'Cancelled', note: r.cancel_reason ?? '', state: 'done' })
    return steps
  }

  steps.push({
    title: 'Confirmed by owner',
    note: fmt(r.decided_at),
    state: r.decided_at ? 'done' : 'current',
  })
  steps.push({
    title: 'Camper arrived',
    note: fmt(r.arrived_at),
    state: r.arrived_at ? 'done' : r.decided_at ? 'current' : 'todo',
  })
  steps.push({
    title: 'Checked in',
    note: fmt(r.checked_in_at),
    state: r.checked_in_at ? 'done' : r.arrived_at || r.decided_at ? 'current' : 'todo',
  })
  steps.push({
    title: 'Stay completed',
    note: fmt(r.checked_out_at),
    state: r.status === 'completed' ? 'done' : 'todo',
  })

  return steps
}

export async function getMyBookingDetail(camperId: string, id: string) {
  return asUser(camperId, async (client) => {
    const { rows } = await client.query<CamperBookingRow>(
      `${SELECT}
        where b.id = $1 and b.camper_id = $2`,
      [id, camperId],
    )

    const row = rows[0]
    if (!row) {
      throw httpError(404, 'not_found', 'Booking not found.')
    }

    return {
      booking: toCamperBookingView(row),
      timeline: buildTimeline(row),
      placesLeft: 0,
    }
  })

  
  
}


type CreateBookingInput = {
  campsiteId: string
  checkIn: string
  checkOut: string
  guests: number
  contactName: string
  contactPhone: string
  contactEmail: string
  arrivalWindow: string
  gear: string
  note?: string
}

export async function createMyBooking(camperId: string, input: CreateBookingInput) {
  return asUser(camperId, async (client) => {
    // Validate the dates, including impossible calendar dates.
    const validDate = (value: string) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
      const parsed = new Date(`${value}T00:00:00Z`)
      return !Number.isNaN(parsed.getTime()) &&
        parsed.toISOString().slice(0, 10) === value
    }

    if (!validDate(input.checkIn) || !validDate(input.checkOut)) {
      throw httpError(400, 'invalid_dates', 'Please provide valid booking dates.')
    }

    const nights = nightsBetween(input.checkIn, input.checkOut)

    if (input.checkIn < vnToday() || nights < 1 || nights > 366) {
      throw httpError(400, 'invalid_dates', 'Please choose valid future dates, up to 366 nights.')
    }

    if (!Number.isInteger(input.guests) || input.guests < 1) {
      throw httpError(400, 'invalid_guests', 'Please provide a valid guest count.')
    }

    // Only listed, active campsites can receive booking requests.
    const siteResult = await client.query<{
      id: string
      base_price_vnd: number
      max_capacity: number
    }>(
      `select id, base_price_vnd, max_capacity
         from campsites
        where id = $1
          and listing_status = 'listed'
          and is_active = true`,
      [input.campsiteId],
    )

    const site = siteResult.rows[0]

    if (!site) {
      throw httpError(404, 'campsite_not_found', 'This campsite is unavailable.')
    }

    if (input.guests > site.max_capacity) {
      throw httpError(400, 'invalid_guests', 'Guest count exceeds this campsite capacity.')
    }

    // Reserve capacity and create the booking in the same transaction.
    // Reserve capacity and create the booking atomically in the database.
const inserted = await client.query<{ id: string }>(
  `select public.create_camper_booking(
     $1::uuid,
     $2::date,
     $3::date,
     $4::integer,
     $5::text,
     $6::text,
     $7::text,
     $8::text,
     $9::text,
     $10::text
   ) as id`,
  [
    input.campsiteId,
    input.checkIn,
    input.checkOut,
    input.guests,
    input.contactName,
    input.contactPhone,
    input.contactEmail,
    input.arrivalWindow,
    input.gear,
    input.note?.trim() || null,
  ],
)

console.log('[BOOKING RPC RESULT]', {
  rowCount: inserted.rowCount,
  rows: inserted.rows,
})

if (!inserted.rows[0]?.id) {
  throw new Error('Booking RPC did not return a booking ID')
}

const bookingId = inserted.rows[0].id
  const debug = await client.query(
    `select
      auth.uid()::text as auth_uid,
      current_user as db_role,
      (select count(*)::int from public.bookings where id = $1) as visible_booking_count,
      (select count(*)::int from public.campsites where id = $2) as visible_campsite_count`,
    [bookingId, input.campsiteId],
  )
  console.log('[BOOKING DEBUG]', debug.rows[0])

    // Return the booking in the same format used by booking history.
    const result = await client.query<CamperBookingRow>(
      `${SELECT}
        where b.id = $1 and b.camper_id = $2`,
      [bookingId, camperId],
    )

    return toCamperBookingView(result.rows[0])
  })
}

export async function cancelMyBooking(
  camperId: string,
  bookingId: string,
  reason?: string,
) {
  return asUser(camperId, async (client) => {
    // Lock the booking so two cancellation requests cannot release capacity twice.
    const result = await client.query<{
      id: string
      campsite_id: string
      camper_id: string
      owner_id: string
      check_in: string
      check_out: string
      guests: number
      status: BookingStatus
    }>(
      `select b.id, b.campsite_id, b.camper_id,
              c.owner_id, b.check_in::text as check_in,
              b.check_out::text as check_out, b.guests, b.status
         from bookings b
         join campsites c on c.id = b.campsite_id
        where b.id = $1 and b.camper_id = $2
        for update of b`,
      [bookingId, camperId],
    )

    const booking = result.rows[0]

    if (!booking) {
      throw httpError(404, 'not_found', 'Booking not found.')
    }

    assertStatusChange(
      {
        status: booking.status,
        camperId: booking.camper_id,
        ownerId: booking.owner_id,
        checkIn: booking.check_in,
      },
      'cancelled',
      { id: camperId, role: 'camper' },
    )

    await client.query(
      `update bookings
          set status = 'cancelled',
              cancelled_at = now(),
              cancelled_by = $2,
              cancel_reason = $3
        where id = $1`,
      [bookingId, camperId, reason?.trim() || null],
    )

    // Release capacity only if this booking previously held it.
    if (HOLDS_CAPACITY.has(booking.status)) {
      await release(
        client,
        booking.campsite_id,
        booking.check_in,
        booking.check_out,
        booking.guests,
      )
    }

    return { ok: true }
  })
}

