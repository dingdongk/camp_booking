// Mock implementation. Backend team: replace with api<T>('/me/favorites'), '/me/reviews', '/me/reports' from ./client.
// No backend yet (see remove-all-mocks-master-plan.md): name, parameters and return type are the
// contract the real community API must match - only the body changed, from fake records to an
// empty result, so the frontend never shows fabricated data meanwhile.
import type { BookingView, CampsiteSummary, Report, Review } from '../types/models'

export async function getFavoriteIds(): Promise<string[]> {
  return []
}

export async function listFavorites(): Promise<CampsiteSummary[]> {
  return []
}

export async function listMyReviews() {
  return {
    reviews: [] as (Review & { siteName: string; siteAddr: string; bookingRef: string })[],
    awaiting: [] as BookingView[],
  }
}

export async function listMyReports(): Promise<(Report & { siteName: string })[]> {
  return []
}
