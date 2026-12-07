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
