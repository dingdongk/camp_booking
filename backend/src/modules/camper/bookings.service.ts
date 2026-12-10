import { asUser, withTransaction } from '../../db/tx.js'
import { httpError } from '../../utils/errors.js'
import { release, reserve } from '../bookings/capacity.js'
import {
  assertStatusChange,
  HOLDS_CAPACITY,
  nightsBetween,
  totalPrice,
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

function camperActions(status: BookingStatus, checkIn: string) {
  return {
    cancel: status === 'pending' || status === 'confirmed',
    arrive: status === 'confirmed' && vnToday() >= checkIn,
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
    actions: camperActions(r.status, r.check_in),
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
  return withTransaction(async (client) => {
    // Confirm the caller is still an active camper.
    const camperResult = await client.query(
      `select 1
         from profiles
        where id = $1
          and role = 'camper'
          and status = 'active'
        for share`,
      [camperId],
    )

    if (camperResult.rowCount !== 1) {
      throw httpError(403, 'forbidden', 'An active camper account is required to book.')
    }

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

    // Lock the campsite while checking its listing and capacity settings.
    const siteResult = await client.query<{
      id: string
      base_price_vnd: number
      max_capacity: number
    }>(
      `select id, base_price_vnd, max_capacity
         from campsites
        where id = $1
          and listing_status = 'listed'
          and is_active = true
        for share`,
      [input.campsiteId],
    )

    const site = siteResult.rows[0]

    if (!site) {
      throw httpError(404, 'campsite_not_found', 'This campsite is unavailable.')
    }

    if (input.guests > site.max_capacity) {
      throw httpError(400, 'invalid_guests', 'Guest count exceeds this campsite capacity.')
    }

    // Lock and reserve capacity for every night. Any failure rolls back the transaction.
    await reserve(
      client,
      input.campsiteId,
      input.checkIn,
      input.checkOut,
      input.guests,
    )

    // Create the booking in the same transaction as the reservation.
    const inserted = await client.query<{ id: string }>(
      `insert into bookings (
         campsite_id,
         camper_id,
         check_in,
         check_out,
         guests,
         total_price_vnd,
         contact_name,
         contact_phone,
         contact_email,
         arrival_window,
         gear,
         note
       )
       values ($1, $2, $3::date, $4::date, $5, $6, $7, $8, $9, $10, $11, $12)
       returning id`,
      [
        input.campsiteId,
        camperId,
        input.checkIn,
        input.checkOut,
        input.guests,
        totalPrice(site.base_price_vnd, input.checkIn, input.checkOut),
        input.contactName.trim(),
        input.contactPhone.trim(),
        input.contactEmail.trim(),
        input.arrivalWindow,
        input.gear,
        input.note?.trim() || null,
      ],
    )

    const bookingId = inserted.rows[0]?.id

    if (!bookingId) {
      throw new Error('Booking insert did not return a booking ID')
    }

    // Return the booking in the same format used by booking history.
    const result = await client.query<CamperBookingRow>(
      `${SELECT}
        where b.id = $1 and b.camper_id = $2`,
      [bookingId, camperId],
    )

    if (!result.rows[0]) {
      throw new Error('Created booking could not be retrieved')
    }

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

export async function confirmArrival(camperId: string, bookingId: string) {
  return asUser(camperId, async (client) => {
    const result = await client.query<{
      id: string
      camper_id: string
      owner_id: string
      check_in: string
      status: BookingStatus
    }>(
      `select b.id, b.camper_id, c.owner_id, b.check_in::text as check_in, b.status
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
      'arrived',
      { id: camperId, role: 'camper' },
    )

    await client.query(
      `update bookings set status = 'arrived', arrived_at = now() where id = $1`,
      [bookingId],
    )

    return { ok: true }
  })
}

