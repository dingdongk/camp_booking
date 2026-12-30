import { createClient } from '@supabase/supabase-js'
import { afterAll, describe, expect, test } from 'vitest'
import { env } from '../src/config/env.js'
import { pool } from '../src/db/pool.js'
import { asUser } from '../src/db/tx.js'
import { closeFinishedBookings } from '../src/jobs/closeFinishedBookings.js'
import { reserve } from '../src/modules/bookings/capacity.js'
import { deleteTestUsersByEmail } from './testCleanup.js'

const dbUp = env.DATABASE_URL ? await pool.query('select 1').then(() => true, () => false) : false
const authUp = Boolean(env.SUPABASE_URL && env.SUPABASE_SECRET_KEY)
const ready = dbUp && authUp

const admin = ready ? createClient(env.SUPABASE_URL!, env.SUPABASE_SECRET_KEY!) : null

async function createAccount(email: string, fullName: string, role: 'camper' | 'owner') {
  const { data, error } = await admin!.auth.admin.createUser({
    email,
    password: 'Abcdefgh1!',
    email_confirm: true,
    user_metadata: { role, full_name: fullName },
  })
  if (error) throw error
  return data.user!.id
}

let CAMPER1 = ''
let CAMPER2 = ''
let OWNER1 = ''
let PINE_HILL = ''
let EMAIL_CAMPER1 = ''
let EMAIL_CAMPER2 = ''
let EMAIL_OWNER1 = ''

afterAll(async () => {
  if (ready) {
    await pool.query('delete from bookings where campsite_id = $1', [PINE_HILL])
    await pool.query('delete from campsites where id = $1', [PINE_HILL])
    await deleteTestUsersByEmail(pool, admin!, [EMAIL_CAMPER1, EMAIL_CAMPER2, EMAIL_OWNER1])
  }
  await pool.end()
})

if (ready) {
  const stamp = Date.now()
  EMAIL_CAMPER1 = `core-db-camper1-${stamp}@vietcamp.test`
  EMAIL_CAMPER2 = `core-db-camper2-${stamp}@vietcamp.test`
  EMAIL_OWNER1 = `core-db-owner-${stamp}@vietcamp.test`
  CAMPER1 = await createAccount(EMAIL_CAMPER1, 'Core DB Camper 1', 'camper')
  CAMPER2 = await createAccount(EMAIL_CAMPER2, 'Core DB Camper 2', 'camper')
  OWNER1 = await createAccount(EMAIL_OWNER1, 'Core DB Owner', 'owner')
  const { rows } = await pool.query(
    `insert into campsites (owner_id, name, province, address, latitude, longitude, category, base_price_vnd, max_capacity, listing_status)
     values ($1, 'Core DB Test Campsite', 'Lam Dong (Da Lat)', '1 Test Street', 11.95, 108.44, 'forest_mountain', 300000, 20, 'listed')
     returning id`,
    [OWNER1],
  )
  PINE_HILL = rows[0].id

  const far = (n: number) => pool.query(`select (vn_today() + ${n})::text d`).then((r) => r.rows[0].d as string)
  const [from, to] = [await far(90), await far(92)]
  const contact = { name: 'Test Camper', phone: '0900000000', email: 'core-db-test@vietcamp.test' }
  for (const camperId of [CAMPER1, CAMPER2]) {
    await reserve(pool, PINE_HILL, from, to, 2)
    await pool.query(
      `insert into bookings (campsite_id, camper_id, check_in, check_out, guests, total_price_vnd, status, contact_name, contact_phone, contact_email)
       values ($1, $2, $3, $4, 2, 600000, 'pending', $5, $6, $7)`,
      [PINE_HILL, camperId, from, to, contact.name, contact.phone, contact.email],
    )
  }
}

async function rolledBack<T>(fn: (c: import('pg').PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect()
  try {
    await c.query('begin')
    return await fn(c)
  } finally {
    await c.query('rollback')
    c.release()
  }
}

describe.skipIf(!ready)('database', () => {
  test('connections use Vietnam time', async () => {
    const { rows } = await pool.query(
      "select current_setting('TimeZone') tz, vn_today() = (now() at time zone 'Asia/Ho_Chi_Minh')::date same_day",
    )
    expect(rows[0]).toEqual({ tz: 'Asia/Ho_Chi_Minh', same_day: true })
  })

  test('asUser makes RLS see the user', async () => {
    const all = (await pool.query('select count(*)::int n from bookings where campsite_id = $1', [PINE_HILL])).rows[0].n
    const mine = await asUser(CAMPER1, async (c) => {
      const uid = (await c.query('select auth.uid() uid')).rows[0].uid
      const n = (await c.query('select count(*)::int n from bookings where campsite_id = $1', [PINE_HILL])).rows[0].n
      return { uid, n }
    })
    expect(mine.uid).toBe(CAMPER1)
    expect(mine.n).toBeGreaterThan(0)
    expect(mine.n).toBeLessThan(all)
  })

  test('two people booking the last places at the same time: only one succeeds', async () => {
    const day = (await pool.query("select (vn_today() + 60)::text d")).rows[0].d as string
    const next = (await pool.query("select (vn_today() + 61)::text d")).rows[0].d as string
    const a = await pool.connect()
    const b = await pool.connect()
    try {
      await a.query('begin')
      await b.query('begin')
      await reserve(a, PINE_HILL, day, next, 15)
      const second = reserve(b, PINE_HILL, day, next, 10)
      await new Promise((r) => setTimeout(r, 200))
      await a.query('commit')
      await expect(second).rejects.toMatchObject({ status: 409, code: 'not_enough_places' })
      await b.query('rollback')
      const left = (await pool.query(
        'select capacity - booked n from campsite_day_inventory where campsite_id = $1 and day = $2', [PINE_HILL, day],
      )).rows[0].n
      expect(left).toBe(5)
    } finally {
      await a.query('rollback').catch(() => {})
      await pool.query('delete from campsite_day_inventory where campsite_id = $1 and day = $2', [PINE_HILL, day])
      a.release()
      b.release()
    }
  })

  test('daily job closes overdue bookings and gives places back (rolled back)', async () => {
    const contact = { name: 'Test Camper', phone: '0900000000', email: 'core-db-test@vietcamp.test' }
    const day = (n: number) => pool.query(`select (vn_today() + ${n})::text d`).then((r) => r.rows[0].d as string)
    const fixtures: { status: string; from: string; to: string; guests: number }[] = [
      { status: 'checked_in', from: await day(-5), to: await day(-1), guests: 2 },
      { status: 'confirmed', from: await day(-6), to: await day(-2), guests: 1 },
      { status: 'pending', from: await day(0), to: await day(2), guests: 1 },
    ]
    for (const f of fixtures) {
      await reserve(pool, PINE_HILL, f.from, f.to, f.guests)
      await pool.query(
        `insert into bookings (campsite_id, camper_id, check_in, check_out, guests, total_price_vnd, status, contact_name, contact_phone, contact_email)
         values ($1, $2, $3, $4, $5, 600000, $6, $7, $8, $9)`,
        [PINE_HILL, CAMPER1, f.from, f.to, f.guests, f.status, contact.name, contact.phone, contact.email],
      )
    }

    await rolledBack(async (c) => {
      const closed = await closeFinishedBookings(c)
      const left = (await c.query(
        `select count(*)::int n from bookings
          where campsite_id = $1
            and ((status in ('confirmed','arrived','checked_in') and check_out < vn_today())
              or (status = 'pending' and check_in <= vn_today()))`,
        [PINE_HILL],
      )).rows[0].n
      const mismatch = (await c.query(`select count(*)::int n from campsite_day_inventory i
          where i.campsite_id = $1
            and i.booked <> (select coalesce(sum(b.guests), 0) from bookings b
                              where b.campsite_id = i.campsite_id and i.day >= b.check_in and i.day < b.check_out
                                and b.status in ('pending','confirmed','arrived','checked_in'))`, [PINE_HILL])).rows[0].n
      expect(closed).toBeGreaterThan(0)
      expect(left).toBe(0)
      expect(mismatch).toBe(0)
    })
  })

  test('the capacity constraint stops overbooking even if code skips the check', async () => {
    await expect(rolledBack((c) => c.query(
      `update campsite_day_inventory set booked = capacity + 1 where campsite_id = $1`, [PINE_HILL],
    ))).rejects.toMatchObject({ code: '23514', constraint: 'inventory_within_capacity' })
  })
})
