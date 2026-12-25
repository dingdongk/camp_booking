import type { BookingView, CampsiteSummary, Report, Review } from '../types/models'
import { api } from './client'

export async function getFavoriteIds(): Promise<string[]> {
  return api('/me/favorites/ids')
}

export async function listFavorites(): Promise<CampsiteSummary[]> {
  return api('/me/favorites')
}

export async function addFavorite(campsiteId: string): Promise<{ ok: boolean }> {
  return api('/me/favorites', { method: 'POST', body: JSON.stringify({ campsiteId }) })
}

export async function removeFavorite(campsiteId: string): Promise<{ ok: boolean }> {
  return api(`/me/favorites/${campsiteId}`, { method: 'DELETE' })
}

export async function listMyReviews(): Promise<{
  reviews: (Review & { siteName: string; siteAddr: string; bookingRef: string })[]
  awaiting: BookingView[]
}> {
  return api('/me/reviews')
}

export async function createReview(input: { bookingId: string; rating: number; cleanliness: number; infrastructure: number; body: string }): Promise<{ id: string }> {
  return api('/me/reviews', { method: 'POST', body: JSON.stringify(input) })
}

export async function updateReview(id: string, input: { rating: number; cleanliness: number; infrastructure: number; body: string }): Promise<{ ok: boolean }> {
  return api(`/me/reviews/${id}`, { method: 'PUT', body: JSON.stringify(input) })
}

export async function deleteReview(id: string): Promise<{ ok: boolean }> {
  return api(`/me/reviews/${id}`, { method: 'DELETE' })
}

export async function listMyReports(): Promise<(Report & { siteName: string })[]> {
  return api('/me/reports')
}

export function withdrawMyReport(reportId: string): Promise<void> {
  return api(`/me/reports/${reportId}/withdraw`, { method: 'PATCH' })
}

export async function createReport(campsiteId: string, category: string, body: string, evidence?: { fileName: string; data: string }): Promise<{ id: string }> {
  return api('/me/reports', { method: 'POST', body: JSON.stringify({ campsiteId, category, body, evidence }) })
}
