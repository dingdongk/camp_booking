import { Router } from 'express'
import { z } from 'zod'
import { pool } from '../../db/pool.js'
import { withTransaction } from '../../db/tx.js'
import { auth } from '../../middleware/auth.js'
import { requireRole } from '../../middleware/requireRole.js'
import { validate } from '../../middleware/validate.js'

const queueKey = z.enum(['users', 'campsites', 'verification', 'reports', 'reviews', 'announcements'])
type QueueKey = z.infer<typeof queueKey>
const QUEUE_SEEN = 'admin_queue_seen'

export const adminQueueRouter = Router()
adminQueueRouter.use(auth, requireRole('admin'))

adminQueueRouter.get('/', async (req, res) => {
  const { rows } = await pool.query<{ section: QueueKey; count: number }>(`
    with seen as (
      select link, max(read_at) as last_seen_at
        from notifications
       where user_id = $1 and type = $2
       group by link
    ), pending as (
      select 'users' as section, created_at as event_at from profiles where id <> $1
      union all
      select 'campsites', created_at from campsites
      union all
      select 'verification', created_at from verification_requests where status = 'pending'
      union all
      select 'reports', created_at from reports where status = 'pending'
      union all
      select 'reviews', updated_at from reviews where is_flagged and status = 'visible'
      union all
      select 'announcements', created_at from announcements where author_id <> $1
    )
    select pending.section, count(*)::int as count
      from pending
      left join seen on seen.link = '/admin/' || pending.section
     where pending.event_at > coalesce(seen.last_seen_at, '-infinity'::timestamptz)
     group by pending.section
  `, [req.user!.id, QUEUE_SEEN])
  res.set('Cache-Control', 'private, no-store').json(Object.fromEntries(rows.map(({ section, count }) => [section, count])))
})

adminQueueRouter.put('/:section/seen', validate({ params: z.object({ section: queueKey }) }), async (req, res) => {
  const adminId = req.user!.id
  const path = `/admin/${req.params.section}`

  await withTransaction(async (client) => {
    await client.query('select id from profiles where id = $1 for no key update', [adminId])
    await client.query(`
      with marked as (
        update notifications set read_at = clock_timestamp()
         where user_id = $1 and type = $2 and link = $3
         returning id
      )
      insert into notifications (user_id, type, title, link, read_at)
      select $1, $2, 'Admin queue viewed', $3, clock_timestamp()
       where not exists (select 1 from marked)
    `, [adminId, QUEUE_SEEN, path])
  })
  res.sendStatus(204)
})
