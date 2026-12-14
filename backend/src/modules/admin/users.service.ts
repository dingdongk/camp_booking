import { createClient, type AuthError } from '@supabase/supabase-js'
import type { PoolClient } from 'pg'
import { env } from '../../config/env.js'
import { pool } from '../../db/pool.js'
import { withTransaction } from '../../db/tx.js'
import { httpError } from '../../utils/errors.js'
import { log } from '../../utils/logger.js'
import type { AdminUser, AdminUserCreate, AdminUserEdit, AdminUserQuery } from './users.schemas.js'

const PAGE_SIZE = 15
type UserRow = Omit<AdminUser, 'joined' | 'lastSeen'> & { joined: Date | string; lastSeen: Date | string | null }

const userProjection = `
  select p.id, p.full_name as name, p.email, coalesce(p.phone, '') as phone, p.role, p.status,
         p.created_at as joined, greatest(p.last_seen_at, a.last_sign_in_at) as "lastSeen"
    from profiles p join auth.users a on a.id = p.id
`

function toUser(row: UserRow): AdminUser {
  return { ...row, joined: new Date(row.joined).toISOString(), lastSeen: row.lastSeen && new Date(row.lastSeen).toISOString() }
}

export async function listAdminUsers(input: AdminUserQuery) {
  const { rows: [result] } = await pool.query<{ users: UserRow[]; matching: number; total: number; suspended: number }>(`
    with matches as (
      ${userProjection}
       where ($1::text is null or strpos(lower(concat_ws(' ', p.full_name, p.email, p.phone)), lower($1)) > 0)
         and ($2::user_role is null or p.role = $2) and ($3::account_status is null or p.status = $3)
    ), page as (select * from matches order by joined desc, id desc limit $4 offset $5)
    select coalesce((select json_agg(page order by joined desc, id desc) from page), '[]'::json) as users,
           (select count(*)::int from matches) as matching,
           count(*)::int as total, count(*) filter (where status = 'suspended')::int as suspended
      from profiles
  `, [input.q || null, input.role ?? null, input.status ?? null, PAGE_SIZE, (input.page - 1) * PAGE_SIZE])
  return { ...result, users: result.users.map(toUser), pageSize: PAGE_SIZE }
}

export async function getAdminUser(id: string) {
  const { rows: [user] } = await pool.query<UserRow>(`${userProjection} where p.id = $1`, [id])
  if (!user) throw httpError(404, 'not_found', 'User not found.')
  return toUser(user)
}

function authAdmin() {
  if (!env.SUPABASE_URL || !env.SUPABASE_SECRET_KEY) throw new Error('Supabase Auth settings are missing.')
  return createClient(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (input, init) => fetch(input, {
      ...init, signal: AbortSignal.any([AbortSignal.timeout(10_000), ...(init?.signal ? [init.signal] : [])]),
    }) },
  }).auth.admin
}

function authFailure(err: AuthError) {
  if (err.code === 'email_exists' || err.code === 'user_already_exists' || /already (exists|registered)/i.test(err.message)) {
    return httpError(409, 'duplicate_user', 'An account already uses this email address.')
  }
  if (err.code === 'user_not_found' || err.status === 404) return httpError(404, 'not_found', 'User not found.')
  if (err.code === 'weak_password') return httpError(400, 'invalid_password', 'Choose a stronger password.')
  if (err.status === 400 || err.status === 422) return httpError(400, 'invalid_user', 'Supabase Auth rejected the supplied account details.')
  return httpError(502, 'auth_update_failed', 'Could not update Supabase Auth. Please retry.')
}

function asAdminMutation<T>(actorId: string, change: (client: PoolClient) => Promise<T>): Promise<T> {
  return withTransaction(async (client) => {
    // Recheck the role after serializing Admin account changes, including two admins editing each other.
    await client.query("select pg_advisory_xact_lock(hashtext('vietcamp.admin.users'))")
    const { rowCount } = await client.query("select 1 from profiles where id = $1 and role = 'admin' and status = 'active'", [actorId])
    if (!rowCount) throw httpError(403, 'forbidden', 'Only an active administrator can manage users.')
    return change(client)
  })
}

async function ensureOwnerProfile(client: PoolClient, id: string) {
  await client.query("insert into owner_profiles (user_id, business_name) values ($1, '') on conflict (user_id) do nothing", [id])
}

export async function createAdminUser(actorId: string, input: AdminUserCreate) {
  const auth = authAdmin()
  let createdId: string | undefined
  try {
    return await asAdminMutation(actorId, async (client) => {
      const { data, error } = await auth.createUser({
        email: input.email, password: input.password, email_confirm: true,
        user_metadata: { full_name: input.name, phone: input.phone || null, role: input.role === 'owner' ? 'owner' : 'camper' },
      })
      if (error) throw authFailure(error)
      createdId = data.user?.id
      if (!createdId) throw new Error('Supabase Auth returned no user ID.')

      const { rowCount } = await client.query('update profiles set role = $2, status = $3 where id = $1', [createdId, input.role, input.status])
      if (!rowCount) throw new Error('The new Auth user has no profile.')
      if (input.role === 'owner') await ensureOwnerProfile(client, createdId)
      return { id: createdId }
    })
  } catch (err) {
    if (createdId) {
      // Auth creation committed separately. Clean up only the user just created by this request.
      try {
        const result = await auth.deleteUser(createdId)
        if (result.error) throw result.error
      } catch {
        log('error', 'admin.user.create_cleanup_failed')
      }
    }
    throw err
  }
}

export async function editAdminUser(actorId: string, id: string, input: AdminUserEdit) {
  let emailChangedFrom: string | undefined
  try {
    await asAdminMutation(actorId, async (client) => {
      const { rows: [current] } = await client.query<Pick<AdminUser, 'email' | 'role' | 'status'>>(
        'select role, status, email from profiles where id = $1 for update', [id],
      )
      if (!current) throw httpError(404, 'not_found', 'User not found.')
      if (id === actorId && ((input.role && input.role !== current.role) || (input.status && input.status !== current.status))) {
        throw httpError(409, 'self_restriction', 'You cannot change your own administrator role or suspend your account.')
      }

      await client.query(`
        update profiles set full_name = coalesce($2::text, full_name), email = coalesce($3::text, email),
          phone = case when $4::text is null then phone else nullif($4, '') end,
          role = coalesce($5::user_role, role), status = coalesce($6::account_status, status)
        where id = $1
      `, [id, input.name, input.email, input.phone, input.role, input.status])
      if (input.role === 'owner') await ensureOwnerProfile(client, id)

      // This project creates profiles on Auth INSERT. Email changes also have to reach the Auth identity.
      if (input.email && input.email !== current.email) {
        const auth = authAdmin()
        const { data, error: getError } = await auth.getUserById(id)
        if (getError) throw authFailure(getError)
        const { error } = await auth.updateUserById(id, { email: input.email, email_confirm: true })
        if (error) throw authFailure(error)
        emailChangedFrom = data.user?.email
      }
    })
  } catch (err) {
    if (emailChangedFrom) {
      try {
        await asAdminMutation(actorId, async (client) => {
          const { rows: [current] } = await client.query<{ email: string }>('select email from profiles where id = $1', [id])
          if (current?.email !== emailChangedFrom) return
          const auth = authAdmin()
          const { data, error: getError } = await auth.getUserById(id)
          if (getError) throw getError
          if (data.user?.email !== input.email) return
          const { error } = await auth.updateUserById(id, { email: emailChangedFrom, email_confirm: true })
          if (error) throw error
        })
      } catch {
        log('error', 'admin.user.email_cleanup_failed')
      }
    }
    throw err
  }
}

export async function deleteAdminUser(actorId: string, id: string) {
  if (actorId === id) throw httpError(409, 'self_restriction', 'You cannot delete your own administrator account.')
  await asAdminMutation(actorId, async (client) => {
    // Auth deletion cascades to profiles. Check business records before asking Auth to delete.
    // Do not lock the profile row while waiting for Auth's separate transaction.
    const { rows: [user] } = await client.query<{ hasHistory: boolean }>(`
      select exists (
        select 1 from campsites where owner_id = $1
        union all select 1 from bookings where camper_id = $1 or cancelled_by = $1
        union all select 1 from reviews where author_id = $1 or moderated_by = $1
        union all select 1 from reports where reporter_id = $1 or handled_by = $1
        union all select 1 from verification_requests where submitted_by = $1 or reviewed_by = $1
        union all select 1 from announcements where author_id = $1
      ) as "hasHistory" from profiles where id = $1
    `, [id])
    if (!user) throw httpError(404, 'not_found', 'User not found.')
    if (user.hasHistory) throw httpError(409, 'user_has_history', 'This account has platform records. Suspend it to preserve the history.')
    const { error } = await authAdmin().deleteUser(id)
    if (error) throw authFailure(error)
  })
}
