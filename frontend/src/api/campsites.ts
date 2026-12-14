import type { CalendarDay, CampsiteSummary, MapPoint, Review } from '../types/models'
import { addDays } from '../utils/format'
import { api } from './client'

export interface SearchParams {
  from: string
  to: string
  guests: number
  province?: string
  keyword?: string
  minPrice?: number
  maxPrice?: number
  minRating?: number
  minCapacity?: number
  category?: string
  verification?: string
  facilities?: string[]
  accessibility?: string[]
  sort?: string
}

export const DEFAULT_SEARCH: SearchParams = {
  from: addDays(6),
  to: addDays(8),
  guests: 4,
}

export async function getFilterOptions(): Promise<{
  provinces: string[]
  facilities: string[]
  accessibility: string[]
  categories: string[]
}> {
  return api('/campsites/options')
}

export async function listCampsites(p: SearchParams = DEFAULT_SEARCH): Promise<CampsiteSummary[]> {
  const params = new URLSearchParams()

  params.set('from', p.from)
  params.set('to', p.to)
  params.set('guests', String(p.guests))

  if (p.province) params.set('province', p.province)
  if (p.keyword) params.set('keyword', p.keyword)
  if (p.minPrice !== undefined) params.set('minPrice', String(p.minPrice))
  if (p.maxPrice !== undefined) params.set('maxPrice', String(p.maxPrice))
  if (p.minRating !== undefined) params.set('minRating', String(p.minRating))
  if (p.minCapacity !== undefined) params.set('minCapacity', String(p.minCapacity))
  if (p.category) params.set('category', p.category)
  if (p.verification) params.set('verification', p.verification)
  if (p.facilities?.length) params.set('facilities', p.facilities.join(','))
  if (p.accessibility?.length) params.set('accessibility', p.accessibility.join(','))
  if (p.sort) params.set('sort', p.sort)

  return api(`/campsites?${params.toString()}`)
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
  reviews: (Review & { author: string; ownerReply: string | null; flagCount?: number })[]
  similar: CampsiteSummary[]
  calendar: CalendarDay[]
}> {
  return api(`/campsites/${id}?month=${month}`)
}

export async function getOwnerCampsiteView(
  id: string,
  month: string,
  _p: SearchParams = DEFAULT_SEARCH,
): Promise<{
  site: CampsiteSummary
  owner: { name: string; joined: string; siteCount: number }
  reviews: (Review & { author: string; ownerReply: string | null; flagCount: number })[]
  similar: CampsiteSummary[]
  calendar: CalendarDay[]
}> {
  return api(`/owner/campsites/${id}/view?month=${month}`)
}

export async function getMapPoints(): Promise<MapPoint[]> {
  return []
}
