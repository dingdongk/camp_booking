// Mock implementation except getOwnerProfile/saveOwnerProfile/changePassword (real API, see WP14).
// Backend team: replace getCamperProfile with api<T>('/me/profile') from ./client.
// No backend yet (see remove-all-mocks-master-plan.md): name, parameters and return type are the
// contract the real profile API must match - only the body changed to throw, since there is no
// sensible empty placeholder for "my own profile".
import { api } from './client'

export async function getCamperProfile(): Promise<{
  name: string; dob: string; email: string; phone: string; city: string; bio: string; since: string; notifications: string[]
}> {
  throw new Error('Not connected to a real backend yet.')
}

export type OwnerProfile = {
  biz: string; name: string; email: string; phone: string; addr: string; tax: string; about: string
  notifications: string[]; logoUrl: string | null; memberSince: string
}

export async function getOwnerProfile(): Promise<OwnerProfile> {
  return api('/me/owner-profile')
}

export async function saveOwnerProfile(body: {
  fullName: string; phone?: string; businessName: string; businessAddress?: string; taxCode?: string; about?: string
  notifications: string[]; logo?: { data: string }
}): Promise<OwnerProfile> {
  return api('/me/owner-profile', { method: 'PUT', body: JSON.stringify(body) })
}

export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  await api('/me/password', { method: 'POST', body: JSON.stringify({ currentPassword, newPassword }) })
}
