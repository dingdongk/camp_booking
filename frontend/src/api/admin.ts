import type { Announcement, Campsite, Report, Review, User, VerificationRequest } from '../types/models'

export async function getAdminDashboard() {
  return {
    users: 0,
    campers: 0,
    owners: 0,
    sites: 0,
    approved: 0,
    pendingVerifications: 0,
    openReports: 0,
    flaggedReviews: 0,
    draftAnnouncements: 0,
    oldestVerification: null as { date: string; site: string } | null,
    latestReport: null as { cat: string; site: string } | null,
    chart: [] as [string, number][],
    bookingStatus: [] as { label: string; color: string; n: number; pct: number }[],
    activity: [] as { text: string; when: string; state: 'current' | 'todo' | 'done' }[],
  }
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
