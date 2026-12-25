import { Router } from 'express'
import { z } from 'zod'
import { pool } from '../../db/pool.js'
import { withTransaction } from '../../db/tx.js'
import { auth } from '../../middleware/auth.js'
import { requireRole } from '../../middleware/requireRole.js'
import { validate } from '../../middleware/validate.js'
import { httpError } from '../../utils/errors.js'

const idParams = z.object({ id: z.uuid() })
const statusSchema = z.strictObject({ status: z.enum(['draft', 'published']) })
const announcementSchema = statusSchema.extend({
  title: z.string().trim().min(1).max(150),
  body: z.string().trim().min(1).max(5000),
  audience: z.enum(['all', 'campers', 'owners']),
})

const fields = 'id, title, body, audience, status, created_at as date, published_at as "publishedAt"'

export const adminAnnouncementsRouter = Router()
adminAnnouncementsRouter.use(auth, requireRole('admin'))

adminAnnouncementsRouter.get('/', async (_req, res) => {
  const { rows } = await pool.query(`select ${fields} from announcements order by created_at desc, id desc`)
  res.json(rows)
})

adminAnnouncementsRouter.post('/', validate({ body: announcementSchema }), async (req, res) => {
  const { title, body, audience, status } = announcementSchema.parse(req.body)
  const { rows } = await pool.query(`
    insert into announcements (title, body, audience, status, author_id, published_at)
    values ($1, $2, $3, $4, $5, case when $4::publish_status = 'published' then now() end)
    returning ${fields}
  `, [title, body, audience, status, req.user!.id])
  res.status(201).json(rows[0])
})

adminAnnouncementsRouter.put('/:id', validate({ params: idParams, body: announcementSchema }), async (req, res) => {
  const { title, body, audience, status } = announcementSchema.parse(req.body)
  const { rows } = await pool.query(`
    update announcements
       set title = $2, body = $3, audience = $4, status = $5,
           published_at = case when $5::publish_status = 'published' then coalesce(published_at, now()) end
     where id = $1
     returning ${fields}
  `, [req.params.id, title, body, audience, status])
  if (!rows[0]) throw httpError(404, 'not_found', 'Announcement not found.')
  res.json(rows[0])
})

adminAnnouncementsRouter.patch('/:id/status', validate({ params: idParams, body: statusSchema }), async (req, res) => {
  const { status } = statusSchema.parse(req.body)
  const { rows } = await pool.query(`
    update announcements
       set status = $2, published_at = case when $2::publish_status = 'published' then coalesce(published_at, now()) end
     where id = $1
     returning ${fields}
  `, [req.params.id, status])
  if (!rows[0]) throw httpError(404, 'not_found', 'Announcement not found.')
  res.json(rows[0])
})

adminAnnouncementsRouter.delete('/:id', validate({ params: idParams }), async (req, res) => {
  const { rowCount } = await pool.query('delete from announcements where id = $1', [req.params.id])
  if (!rowCount) throw httpError(404, 'not_found', 'Announcement not found.')
  res.sendStatus(204)
})

function audienceFor(role: string) {
  return role === 'camper' ? 'campers' : role === 'owner' ? 'owners' : 'all'
}

const personalNoticeTypes = ['verification_decision', 'report_status', 'report_listing_hidden', 'booking_status']
const personalNoticeParams = z.object({
  id: z.string().regex(/^[1-9][0-9]{0,18}$/).refine((id) => id.length < 19 || id <= '9223372036854775807'),
})

export const announcementFeedRouter = Router()
announcementFeedRouter.use(auth, requireRole('camper', 'owner'))

announcementFeedRouter.get('/', async (req, res) => {
  const user = req.user!
  const { rows } = await pool.query(`
    select a.id::text as id, a.title, a.body, a.published_at as "publishedAt",
           'announcement' as kind, null::text as "actionUrl",
           exists (
             select 1 from notifications n
              where n.user_id = $2 and n.type = 'announcement'
                and n.link = '/me/announcements?notice=' || a.id::text
                and n.read_at >= coalesce(a.published_at, a.created_at)
           ) as "isRead"
      from announcements a
     where a.status = 'published' and (a.audience = 'all' or a.audience = $1)
    union all
    select 'notification-' || n.id, n.title, coalesce(n.body, ''), n.created_at,
           n.type, n.link, n.read_at is not null
      from notifications n
     where n.user_id = $2 and n.type = any($3::text[])
     order by "publishedAt" desc nulls last, id desc
  `, [audienceFor(user.role), user.id, personalNoticeTypes])
  res.set('Cache-Control', 'private, no-store').json(rows)
})

announcementFeedRouter.put('/personal/:id/read', validate({ params: personalNoticeParams }), async (req, res) => {
  const { rowCount } = await pool.query(`
    update notifications set read_at = coalesce(read_at, now())
     where id = $1 and user_id = $2 and type = any($3::text[])
  `, [req.params.id, req.user!.id, personalNoticeTypes])
  if (!rowCount) throw httpError(404, 'not_found', 'Notification not found.')
  res.sendStatus(204)
})

announcementFeedRouter.put('/:id/read', validate({ params: idParams }), async (req, res) => {
  const user = req.user!
  const noticeId = req.params.id

  await withTransaction(async (client) => {
    // Serialize receipt writes from multiple tabs for the same user.
    await client.query('select id from profiles where id = $1 for update', [user.id])
    const { rows } = await client.query<{ id: string }>(`
      select id from announcements
       where id = $1 and status = 'published' and (audience = 'all' or audience = $2)
       for share
    `, [noticeId, audienceFor(user.role)])
    if (!rows[0]) throw httpError(404, 'not_found', 'Announcement is no longer available.')

    await client.query(`
      insert into notifications (user_id, type, title, link, read_at)
      select $1, 'announcement', a.title, '/me/announcements?notice=' || a.id::text, clock_timestamp()
        from announcements a
       where a.id = $2 and not exists (
         select 1 from notifications n
          where n.user_id = $1 and n.type = 'announcement'
            and n.link = '/me/announcements?notice=' || a.id::text
            and n.read_at >= coalesce(a.published_at, a.created_at)
       )
    `, [user.id, noticeId])
  })

  res.sendStatus(204)
})
