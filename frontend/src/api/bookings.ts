import type { BookingView, CampsiteSummary, TimelineStep } from '../types/models'
import { DEFAULT_SEARCH } from './campsites'

export async function getBookingDraft(
  _siteId: string,
): Promise<{ site: CampsiteSummary; search: typeof DEFAULT_SEARCH; contact: { name: string; phone: string; email: string } }> {
  throw new Error('Not connected to a real backend yet.')
}

export async function getBooking(_id: string): Promise<BookingView> {
  throw new Error('Not connected to a real backend yet.')
}

export async function getBookingDetail(_id: string): Promise<{ booking: BookingView; timeline: TimelineStep[]; placesLeft: number }> {
  throw new Error('Not connected to a real backend yet.')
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
