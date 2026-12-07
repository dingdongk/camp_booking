import { redirect, type LoaderFunctionArgs } from 'react-router-dom'
import { listOwnerCampsites } from '../api/owner'
import { getCurrentUser, type SessionUser } from './session'

const HOME: Record<SessionUser['role'], string> = { camper: '/me', owner: '/owner', admin: '/admin' }

export function requireRole(role: SessionUser['role']) {
  return async ({ request }: LoaderFunctionArgs) => {
    const user = await getCurrentUser()
    if (!user) throw redirect(`/login?next=${encodeURIComponent(new URL(request.url).pathname)}`)
    if (user.role !== role) throw redirect(HOME[user.role])
    return null
  }
}

export function blockOwnerFromPublic() {
  return async () => {
    const user = await getCurrentUser()
    if (user?.role === 'owner') throw redirect(HOME.owner)
    return null
  }
}

export async function ownerCampsiteEditRedirect() {
  const { sites } = await listOwnerCampsites()
  throw redirect(sites[0] ? `/owner/campsites/${sites[0].id}/edit` : '/owner/campsites/new')
}
