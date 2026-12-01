// Remaining Admin list functions use placeholders until their APIs are implemented.
import type { Announcement, Campsite, Report, Review, User, VerificationRequest } from '../types/models'
import { api } from './client'

type AdminDashboard = {
  users: number
  campers: number
  owners: number
  sites: number
  approved: number
  bookings: number
  pendingVerifications: number
  openReports: number
  flaggedReviews: number
  draftAnnouncements: number
  oldestVerification: { date: string; site: string } | null
  latestReport: { cat: string; site: string } | null
  chart: [string, number][]
  bookingStatus: { label: string; color: string; n: number; pct: number }[]
  activity: { text: string; when: string; state: 'current' | 'todo' | 'done' }[]
}

export function getAdminDashboard(): Promise<AdminDashboard> {
  return api<AdminDashboard>('/admin/dashboard')
}

export async function listUsers(): Promise<(User & { activity: string })[]> {
  return []
}

export async function listAllCampsites(): Promise<Campsite[]> {
  return []
}

export async function listVerificationRequests(): Promise<(VerificationRequest & { siteName: string; prov: string; ownerName: string; ownerEmail: string })[]> {
  return []
}

export async function listReports(): Promise<(Report & { siteName: string; owner: string; reporter: string; reporterEmail: string })[]> {
  return []
}

export async function listReviews(): Promise<(Review & { siteName: string; prov: string; author: string; email: string; bookingRef: string })[]> {
  return []
}

export async function listAnnouncements(): Promise<Announcement[]> {
  return []
}
