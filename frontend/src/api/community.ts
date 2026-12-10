import type { BookingView, CampsiteSummary, Report, Review } from '../types/models'

export async function getFavoriteIds(): Promise<string[]> {
  return []
}

export async function listFavorites(): Promise<CampsiteSummary[]> {
  return []
}

export async function addFavorite(_campsiteId: string): Promise<{ ok: boolean }> {
  return { ok: true }
}

export async function removeFavorite(_campsiteId: string): Promise<{ ok: boolean }> {
  return { ok: true }
}

export async function listMyReviews(): Promise<{
  reviews: (Review & { siteName: string; siteAddr: string; bookingRef: string })[]
  awaiting: BookingView[]
}> {
  return { reviews: [], awaiting: [] }
}

export async function createReview(_input: { bookingId: string; rating: number; cleanliness: number; infrastructure: number; body: string }): Promise<{ id: string }> {
  return { id: '' }
}

export async function updateReview(_id: string, _input: { rating: number; cleanliness: number; infrastructure: number; body: string }): Promise<{ ok: boolean }> {
  return { ok: true }
}

export async function deleteReview(_id: string): Promise<{ ok: boolean }> {
  return { ok: true }
}

export async function listMyReports(): Promise<(Report & { siteName: string })[]> {
  return []
}

export async function createReport(_campsiteId: string, _category: string, _body: string, _evidence?: { fileName: string; data: string }): Promise<{ id: string }> {
  return { id: '' }
}
