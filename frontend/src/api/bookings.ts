// Mock implementation. Backend team: replace with api<T>('/bookings'), api<T>('/me/bookings') ... from ./client.
// No backend yet (see remove-all-mocks-master-plan.md): name, parameters and return type are the
// contract the real CAM-01/WP09 API must match - only the body changed, from fake records to an
// empty/zero result, so the frontend never shows fabricated data meanwhile.
import type { BookingView, CampsiteSummary, TimelineStep } from '../types/models'
import { DEFAULT_SEARCH } from './campsites'
import { api } from './client'
import { getCampsiteDetail } from './campsites'
import { getCamperProfile } from './profile'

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

export async function createMyBooking(input: {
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
  return api<BookingView>('/me/bookings', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export async function cancelMyBooking(id: string): Promise<{ ok: boolean }> {
  return api(`/me/bookings/${id}/cancel`, {
    method: 'POST',
  })
}

export async function confirmArrival(id: string): Promise<{ ok: boolean }> {
  return api(`/me/bookings/${id}/arrive`, {
    method: 'POST',
  })
}

export async function getBookingDetail(
  id: string,
): Promise<{ booking: BookingView; timeline: TimelineStep[]; placesLeft: number }> {
  return api(`/me/bookings/${id}`)
}

export async function listMyBookings(): Promise<BookingView[]> {
  return api('/me/bookings')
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
