import { redirect, type LoaderFunctionArgs } from 'react-router-dom'
import { listOwnerCampsites } from '../api/owner'
import { getCurrentUser, type SessionUser } from './session'

const HOME: Record<SessionUser['role'], string> = { camper: '/me', owner: '/owner', admin: '/admin' }

/** Layout-route loader: not signed in -> /login?next=…; signed in with the wrong role -> that role's home. */
export function requireRole(role: SessionUser['role']) {
  return async ({ request }: LoaderFunctionArgs) => {
    const user = await getCurrentUser()
    if (!user) throw redirect(`/login?next=${encodeURIComponent(new URL(request.url).pathname)}`)
    if (user.role !== role) throw redirect(HOME[user.role])
    return null
  }
}

/** Public-area loader: an owner is confined to /owner/*, so bounce them there on sight. */
export function blockOwnerFromPublic() {
  return async () => {
    const user = await getCurrentUser()
    if (user?.role === 'owner') throw redirect(HOME.owner)
    return null
  }
}

/** Route-only redirect: sends the owner to their existing campsite's edit form, or to the create form if they have none. */
export async function ownerCampsiteEditRedirect() {
  const { sites } = await listOwnerCampsites()
  throw redirect(sites[0] ? `/owner/campsites/${sites[0].id}/edit` : '/owner/campsites/new')
}
