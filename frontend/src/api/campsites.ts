// Mock implementation. Backend team: replace each body with api<T>('/campsites...') from ./client.
// No backend yet (see remove-all-mocks-master-plan.md): name, parameters and return type are the
// contract the real public search/detail API must match - only the body changed, from fake
// records to an empty/zero result, so the frontend never shows fabricated data meanwhile.
import type { CalendarDay, CampsiteSummary, MapPoint, Review } from '../types/models'
import { addDays } from '../utils/format'
import { api } from './client'

export interface SearchParams {
  from: string
  to: string
  guests: number
}

export const DEFAULT_SEARCH: SearchParams = { from: addDays(6), to: addDays(8), guests: 4 }

export async function getFilterOptions(): Promise<{
  provinces: string[]
  facilities: string[]
  accessibility: string[]
  categories: string[]
}> {
  return api('/campsites/options')
}

export async function listCampsites(_p: SearchParams = DEFAULT_SEARCH): Promise<CampsiteSummary[]> {
  return api('/campsites')
}

export async function getHome(): Promise<{
  featured: CampsiteSummary[]
  recommended: CampsiteSummary[]
  destinations: { name: string; count: number }[]
  testimonials: (Review & { author: string; siteName: string })[]
  siteCount: number
  provCount: number
}> {
  return api('/campsites/home')
}

// Owner-only self-preview (see .claude/todolist/campsite-owner-view.md): backed by
// GET /owner/campsites/:id/view, not a public detail endpoint. `similar` is always empty here.
export async function getCampsiteDetail(
  id: string,
  month: string,
  _p: SearchParams = DEFAULT_SEARCH,
): Promise<{
  site: CampsiteSummary
  owner: { name: string; joined: string; siteCount: number }
  reviews: (Review & { author: string })[]
  similar: CampsiteSummary[]
  calendar: CalendarDay[]
}> {
  return api(`/campsites/${id}?month=${month}`)
}

export async function getMapPoints(): Promise<MapPoint[]> {
  return []
}
