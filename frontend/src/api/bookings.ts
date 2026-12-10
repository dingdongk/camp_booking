import type { BookingView, CampsiteSummary, TimelineStep } from '../types/models'
import { DEFAULT_SEARCH } from './campsites'
import { getCampsiteDetail } from './campsites'
import { getCamperProfile } from './profile'

const BLANK_BOOKING: BookingView = {
  id: '',
  ref: '',
  siteId: '',
  camperId: '',
  from: '',
  to: '',
  guests: 0,
  status: 'pending',
  created: '',
  arrival: '',
  gear: '',
  note: '',
  arrived: false,
  checkedIn: false,
  checkedOut: false,
  reviewed: false,
  site: { id: '', name: '', addr: '', prov: '', hue: '#2F5D3A', ver: 'none', owner: '', price: 0, cap: 0, rating: 0 },
  ownerPhone: '',
  camper: { id: '', name: '', phone: '', email: '', completedStays: 0 },
  nights: 0,
  total: 0,
  actions: { cancel: false, arrive: false, checkout: false, review: false, rebook: false, checkin: false, complete: false },
}

export async function getBookingDraft(
  siteId: string,
  search: typeof DEFAULT_SEARCH = DEFAULT_SEARCH,
): Promise<{
  site: CampsiteSummary
  search: typeof DEFAULT_SEARCH
  contact: { name: string; phone: string; email: string }
}> {
  const [detail, profile] = await Promise.all([
    getCampsiteDetail(siteId, search.from.slice(0, 7)),
    getCamperProfile(),
  ])

  return {
    site: detail.site,
    search,
    contact: {
      name: profile.name,
      phone: profile.phone,
      email: profile.email,
    },
  }
}

export async function createMyBooking(_input: {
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
}): Promise<BookingView> {
  return BLANK_BOOKING
}

export async function cancelMyBooking(_id: string): Promise<{ ok: boolean }> {
  return { ok: true }
}

export async function confirmArrival(_id: string): Promise<{ ok: boolean }> {
  return { ok: true }
}

export async function getBookingDetail(
  _id: string,
): Promise<{ booking: BookingView; timeline: TimelineStep[]; placesLeft: number }> {
  return { booking: BLANK_BOOKING, timeline: [], placesLeft: 0 }
}

export async function listMyBookings(): Promise<BookingView[]> {
  return []
}

export async function getCamperDashboard() {
  return {
    upcoming: [] as BookingView[],
    pending: 0,
    completed: 0,
    reviewable: 0,
    favorites: [] as CampsiteSummary[],
    chart: [] as [string, number][],
    total: 0,
    nights: 0,
    reviews: 0,
    reports: 0,
    activity: [] as { text: string; when: string; done: boolean }[],
  }
}
