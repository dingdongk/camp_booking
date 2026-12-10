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

const BLANK_SITE: CampsiteSummary = {
  id: '',
  name: '',
  prov: '',
  addr: '',
  ownerId: '',
  owner: '',
  price: 0,
  cap: 0,
  rating: 0,
  nrev: 0,
  clean: 0,
  infra: 0,
  ver: 'none',
  listing: 'draft',
  active: false,
  cat: '',
  area: '',
  hue: '#2F5D3A',
  photos: [],
  since: '',
  desc: '',
  fac: [],
  srv: [],
  acc: [],
  lat: 0,
  lng: 0,
  district: '',
  zoom: 12,
  near: [],
  stay: [],
  placesLeft: 0,
}

export async function getFilterOptions(): Promise<{
  provinces: string[]
  facilities: string[]
  accessibility: string[]
  categories: string[]
}> {
  return { provinces: [], facilities: [], accessibility: [], categories: [] }
}

export async function listCampsites(_p: SearchParams = DEFAULT_SEARCH): Promise<CampsiteSummary[]> {
  return []
}

export async function getHome(): Promise<{
  featured: CampsiteSummary[]
  recommended: CampsiteSummary[]
  destinations: { name: string; count: number }[]
  testimonials: (Review & { author: string; siteName: string })[]
  siteCount: number
  provCount: number
}> {
  return { featured: [], recommended: [], destinations: [], testimonials: [], siteCount: 0, provCount: 0 }
}

export async function getCampsiteDetail(
  _id: string,
  _month: string,
  _p: SearchParams = DEFAULT_SEARCH,
): Promise<{
  site: CampsiteSummary
  owner: { name: string; joined: string; siteCount: number }
  reviews: (Review & { author: string; ownerReply: string | null; flagCount?: number })[]
  similar: CampsiteSummary[]
  calendar: CalendarDay[]
}> {
  return { site: BLANK_SITE, owner: { name: '', joined: '', siteCount: 0 }, reviews: [], similar: [], calendar: [] }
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
