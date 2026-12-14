import { createClient } from '@supabase/supabase-js'
import request from 'supertest'
import { afterAll, describe, expect, test } from 'vitest'
import { app } from '../src/app.js'
import { env } from '../src/config/env.js'
import { pool } from '../src/db/pool.js'
import { release, reserve } from '../src/modules/bookings/capacity.js'
import { removeFile } from '../src/db/storage.js'

// The whole team shares this database and it has no seed data (see database/README.md), so this
// file creates its own throwaway accounts/campsite below and deletes them again in afterAll.
const dbUp = env.DATABASE_URL ? await pool.query('select 1').then(() => true, () => false) : false
const authUp = Boolean(env.SUPABASE_URL && env.SUPABASE_SECRET_KEY)
const ready = dbUp && authUp

const PASSWORD = 'Abcdefgh1!'
const stamp = Date.now()
const EMAIL_OWNER_A = `owner-campsites-a-${stamp}@vietcamp.test`
const EMAIL_OWNER_B = `owner-campsites-b-${stamp}@vietcamp.test`
const EMAIL_CAMPER = `owner-campsites-camper-${stamp}@vietcamp.test`

let tokenA = ''
let tokenB = ''
let tokenCamper = ''
let campsiteId = ''

const validBody = {
  name: 'Pine Hill Camping',
  province: 'Lam Dong (Da Lat)',
  address: '1 Test Street',
  latitude: 11.95,
  longitude: 108.44,
  category: 'forest_mountain',
  description: 'A quiet forest campsite.',
  basePriceVnd: 300000,
  maxCapacity: 20,
  listingStatus: 'draft',
}

// Each owner account may now only ever create one campsite (see owner-one-campsite-publish-only.md),
// so any test that needs an additional successful create must register its own throwaway owner.
async function registerOwner(label: string): Promise<{ token: string; email: string }> {
  const email = `owner-campsites-${label}-${stamp}@vietcamp.test`
  await request(app).post('/api/v1/auth/register').send({ email, password: PASSWORD, fullName: label, role: 'owner' })
  const login = await request(app).post('/api/v1/auth/login').send({ email, password: PASSWORD })
  return { token: login.body.accessToken, email }
}

if (ready) {
  await request(app).post('/api/v1/auth/register').send({ email: EMAIL_OWNER_A, password: PASSWORD, fullName: 'Owner A', role: 'owner' })
  await request(app).post('/api/v1/auth/register').send({ email: EMAIL_OWNER_B, password: PASSWORD, fullName: 'Owner B', role: 'owner' })
  await request(app).post('/api/v1/auth/register').send({ email: EMAIL_CAMPER, password: PASSWORD, fullName: 'Camper', role: 'camper' })
  const loginA = await request(app).post('/api/v1/auth/login').send({ email: EMAIL_OWNER_A, password: PASSWORD })
  const loginB = await request(app).post('/api/v1/auth/login').send({ email: EMAIL_OWNER_B, password: PASSWORD })
  const loginCamper = await request(app).post('/api/v1/auth/login').send({ email: EMAIL_CAMPER, password: PASSWORD })
  tokenA = loginA.body.accessToken
  tokenB = loginB.body.accessToken
  tokenCamper = loginCamper.body.accessToken
}

afterAll(async () => {
  if (ready) {
    if (campsiteId) {
      await pool.query('delete from bookings where campsite_id = $1', [campsiteId])
      await pool.query('delete from campsites where id = $1', [campsiteId])
    }
    const admin = createClient(env.SUPABASE_URL!, env.SUPABASE_SECRET_KEY!)
    const { data } = await admin.auth.admin.listUsers()
    for (const email of [EMAIL_OWNER_A, EMAIL_OWNER_B, EMAIL_CAMPER]) {
      const found = data.users.find((u) => u.email === email)
      if (found) await admin.auth.admin.deleteUser(found.id)
    }
  }
  await pool.end()
})

describe.skipIf(!ready)('GET /api/v1/owner/campsites/options', () => {
  test('returns provinces, categories and amenities split by kind', async () => {
    const res = await request(app).get('/api/v1/owner/campsites/options').set('Authorization', `Bearer ${tokenA}`)
    expect(res.status).toBe(200)
    expect(res.body.provinces).toContain('Lam Dong (Lam Dong, Binh Thuan, Dak Nong)')
    expect(res.body.categories).toEqual(expect.arrayContaining([{ value: 'forest_mountain', label: 'Forest & mountain' }]))
    expect(res.body.amenities.facility.length).toBeGreaterThan(0)
    expect(res.body.amenities.accessibility.length).toBeGreaterThan(0)
  })

  test('a camper cannot reach owner endpoints -> 403', async () => {
    const res = await request(app).get('/api/v1/owner/campsites/options').set('Authorization', `Bearer ${tokenCamper}`)
    expect(res.status).toBe(403)
  })
})

describe.skipIf(!ready)('POST /api/v1/owner/campsites', () => {
  test('valid draft campsite -> 201 with an id', async () => {
    const res = await request(app).post('/api/v1/owner/campsites').set('Authorization', `Bearer ${tokenA}`).send(validBody)
    expect(res.status).toBe(201)
    expect(res.body.id).toBeTruthy()
    campsiteId = res.body.id
  })

  test('owner who already has a campsite cannot create another -> 409', async () => {
    const res = await request(app).post('/api/v1/owner/campsites').set('Authorization', `Bearer ${tokenA}`).send(validBody)
    expect(res.status).toBe(409)
  })

  test('negative price -> 400', async () => {
    const res = await request(app)
      .post('/api/v1/owner/campsites')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ ...validBody, basePriceVnd: -1 })
    expect(res.status).toBe(400)
  })

  test('zero capacity -> 400', async () => {
    const res = await request(app)
      .post('/api/v1/owner/campsites')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ ...validBody, maxCapacity: 0 })
    expect(res.status).toBe(400)
  })

  test('two cover photos -> 400', async () => {
    const res = await request(app)
      .post('/api/v1/owner/campsites')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        ...validBody,
        photos: [
          { kind: 'existing', path: `${EMAIL_OWNER_A}/a.jpg`, isCover: true, sortOrder: 0 },
          { kind: 'existing', path: `${EMAIL_OWNER_A}/b.jpg`, isCover: true, sortOrder: 1 },
        ],
      })
    expect(res.status).toBe(400)
  })

  test('owner sending listingStatus "hidden" -> 403', async () => {
    const res = await request(app)
      .post('/api/v1/owner/campsites')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ ...validBody, listingStatus: 'hidden' })
    expect(res.status).toBe(403)
  })

  test('a camper cannot create a campsite -> 403', async () => {
    const res = await request(app).post('/api/v1/owner/campsites').set('Authorization', `Bearer ${tokenCamper}`).send(validBody)
    expect(res.status).toBe(403)
  })
})

describe.skipIf(!ready)('GET/PUT/DELETE /api/v1/owner/campsites/:id', () => {
  test('owner B cannot see owner A campsite -> 404', async () => {
    const res = await request(app).get(`/api/v1/owner/campsites/${campsiteId}`).set('Authorization', `Bearer ${tokenB}`)
    expect(res.status).toBe(404)
  })

  test('owner B cannot update owner A campsite -> 404', async () => {
    const res = await request(app)
      .put(`/api/v1/owner/campsites/${campsiteId}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ ...validBody, listingStatus: 'listed' })
    expect(res.status).toBe(404)
  })

  test('owner updates own campsite to listed, with amenities and a stay option -> GET reflects it', async () => {
    const options = await request(app).get('/api/v1/owner/campsites/options').set('Authorization', `Bearer ${tokenA}`)
    const amenityId = options.body.amenities.facility[0].id as number

    const put = await request(app)
      .put(`/api/v1/owner/campsites/${campsiteId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        ...validBody,
        listingStatus: 'listed',
        amenityIds: [amenityId],
        photos: [{ kind: 'existing', path: `${EMAIL_OWNER_A}/cover.jpg`, isCover: true, sortOrder: 0 }],
        stayOptions: [{ name: 'Own tent pitch', priceVnd: 100000, sortOrder: 0 }],
        nearbyPlaces: [{ name: 'Waterfall', distanceLabel: '1.2 km' }],
      })
    expect(put.status).toBe(200)

    const get = await request(app).get(`/api/v1/owner/campsites/${campsiteId}`).set('Authorization', `Bearer ${tokenA}`)
    expect(get.status).toBe(200)
    expect(get.body.listingStatus).toBe('listed')
    expect(get.body.amenityIds).toEqual([amenityId])
    expect(get.body.photos).toEqual([
      { path: `${EMAIL_OWNER_A}/cover.jpg`, url: expect.any(String), isCover: true, sortOrder: 0 },
    ])
    expect(get.body.stayOptions[0]).toMatchObject({ name: 'Own tent pitch', priceVnd: 100000 })
    expect(get.body.nearbyPlaces).toEqual([{ name: 'Waterfall', distanceLabel: '1.2 km' }])
  })

  test('GET /api/v1/owner/campsites lists it with real fields', async () => {
    const res = await request(app).get('/api/v1/owner/campsites').set('Authorization', `Bearer ${tokenA}`)
    expect(res.status).toBe(200)
    const mine = res.body.sites.find((s: { id: string }) => s.id === campsiteId)
    expect(mine).toMatchObject({ listingStatus: 'listed', isActive: true, verificationStatus: 'none' })
  })

  test('owner views their own listed campsite -> 200 with real fields, no reviews yet', async () => {
    const month = new Date().toISOString().slice(0, 7)
    const res = await request(app).get(`/api/v1/owner/campsites/${campsiteId}/view?month=${month}`).set('Authorization', `Bearer ${tokenA}`)
    expect(res.status).toBe(200)
    expect(res.body.site).toMatchObject({
      id: campsiteId,
      name: 'Pine Hill Camping',
      cap: 20,
      fac: expect.arrayContaining([expect.any(String)]),
      acc: [],
      stay: [['Own tent pitch', '', 100000]],
      near: ['Waterfall — 1.2 km'],
      nrev: 0,
      rating: 0,
    })
    expect(res.body.owner.siteCount).toBeGreaterThan(0)
    expect(res.body.reviews).toEqual([])
    expect(res.body.similar).toEqual([])
    expect(Array.isArray(res.body.calendar)).toBe(true)
    expect(res.body.calendar.length).toBeGreaterThan(27)
  })

  test('owner B cannot view owner A campsite -> 404', async () => {
    const month = new Date().toISOString().slice(0, 7)
    const res = await request(app).get(`/api/v1/owner/campsites/${campsiteId}/view?month=${month}`).set('Authorization', `Bearer ${tokenB}`)
    expect(res.status).toBe(404)
  })

  test('a camper cannot view a campsite via the owner view endpoint -> 403', async () => {
    const month = new Date().toISOString().slice(0, 7)
    const res = await request(app).get(`/api/v1/owner/campsites/${campsiteId}/view?month=${month}`).set('Authorization', `Bearer ${tokenCamper}`)
    expect(res.status).toBe(403)
  })

  test('viewing a non-existent campsite -> 404', async () => {
    const month = new Date().toISOString().slice(0, 7)
    const res = await request(app)
      .get(`/api/v1/owner/campsites/00000000-0000-0000-0000-000000000000/view?month=${month}`)
      .set('Authorization', `Bearer ${tokenA}`)
    expect(res.status).toBe(404)
  })

  test('owner B cannot toggle owner A campsite active -> 404', async () => {
    const res = await request(app)
      .patch(`/api/v1/owner/campsites/${campsiteId}/active`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ isActive: false })
    expect(res.status).toBe(404)
  })

  test('owner toggles active off then back on', async () => {
    const off = await request(app)
      .patch(`/api/v1/owner/campsites/${campsiteId}/active`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ isActive: false })
    expect(off.status).toBe(200)

    const list = await request(app).get('/api/v1/owner/campsites').set('Authorization', `Bearer ${tokenA}`)
    expect(list.body.sites.find((s: { id: string }) => s.id === campsiteId).isActive).toBe(false)

    const on = await request(app)
      .patch(`/api/v1/owner/campsites/${campsiteId}/active`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ isActive: true })
    expect(on.status).toBe(200)
  })

  test('confirm-active sets active_confirmed_at on listed campsites', async () => {
    const res = await request(app).post('/api/v1/owner/campsites/confirm-active').set('Authorization', `Bearer ${tokenA}`)
    expect(res.status).toBe(200)
    const { rows } = await pool.query('select active_confirmed_at from campsites where id = $1', [campsiteId])
    expect(rows[0].active_confirmed_at).not.toBeNull()
  })

  test('delete is blocked while a booking still holds capacity, then succeeds once it is gone', async () => {
    const day = (await pool.query("select (vn_today() + 120)::text d")).rows[0].d as string
    const next = (await pool.query("select (vn_today() + 122)::text d")).rows[0].d as string
    const camperId = (await request(app).get('/api/v1/me').set('Authorization', `Bearer ${tokenCamper}`)).body.id

    // reserve() + the booking insert run in one transaction so core.db.test.ts's cross-campsite
    // inventory-vs-bookings consistency check (running concurrently, in another file) never
    // observes the brief in-between state where the reservation exists but the booking row doesn't.
    const client = await pool.connect()
    let bookingId: string
    try {
      await client.query('begin')
      await reserve(client, campsiteId, day, next, 2)
      const { rows } = await client.query(
        `insert into bookings (campsite_id, camper_id, check_in, check_out, guests, total_price_vnd, status, contact_name, contact_phone, contact_email)
         values ($1, $2, $3, $4, 2, 600000, 'pending', 'Test Camper', '0900000000', 'owner-campsites-test@vietcamp.test')
         returning id`,
        [campsiteId, camperId, day, next],
      )
      bookingId = rows[0].id
      await client.query('commit')
    } catch (err) {
      await client.query('rollback')
      throw err
    } finally {
      client.release()
    }

    const blocked = await request(app).delete(`/api/v1/owner/campsites/${campsiteId}`).set('Authorization', `Bearer ${tokenA}`)
    expect(blocked.status).toBe(409)

    // A real cancellation calls release() in the same transaction as the status change; mirror
    // that here so campsite_day_inventory stays consistent with bookings for the shared checks
    // in tests/core.db.test.ts, which run concurrently against the whole database.
    await pool.query('delete from bookings where id = $1', [bookingId])
    await release(pool, campsiteId, day, next, 2)

    const ok = await request(app).delete(`/api/v1/owner/campsites/${campsiteId}`).set('Authorization', `Bearer ${tokenA}`)
    expect(ok.status).toBe(200)

    const { rows: after } = await pool.query('select listing_status from campsites where id = $1', [campsiteId])
    expect(after[0].listing_status).toBe('draft')
  })
})

const PNG_HEADER = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
const validPngBase64 = (size = 32) => Buffer.concat([PNG_HEADER, Buffer.alloc(size)]).toString('base64')
const invalidPhotoBase64 = Buffer.from('not actually an image').toString('base64')

describe.skipIf(!ready)('campsite photo upload (base64 embedded in the save request, orchestrated by the backend)', () => {
  const photoCampsiteIds: string[] = []
  const uploadedStoragePaths: string[] = []
  const photoOwnerEmails: string[] = []

  afterAll(async () => {
    for (const path of uploadedStoragePaths) await removeFile('campsite-photos', path).catch(() => {})
    if (photoCampsiteIds.length) await pool.query('delete from campsites where id = any($1)', [photoCampsiteIds])
    if (photoOwnerEmails.length) {
      const admin = createClient(env.SUPABASE_URL!, env.SUPABASE_SECRET_KEY!)
      const { data } = await admin.auth.admin.listUsers()
      for (const email of photoOwnerEmails) {
        const found = data.users.find((u) => u.email === email)
        if (found) await admin.auth.admin.deleteUser(found.id)
      }
    }
  })

  test('draft campsite with a "new" photo -> the photo is never saved, regardless of what the client sent', async () => {
    const { token, email } = await registerOwner('photo1')
    photoOwnerEmails.push(email)
    const res = await request(app)
      .post('/api/v1/owner/campsites')
      .set('Authorization', `Bearer ${token}`)
      .send({ ...validBody, listingStatus: 'draft', photos: [{ kind: 'new', data: validPngBase64(), isCover: true, sortOrder: 0 }] })
    expect(res.status).toBe(201)
    photoCampsiteIds.push(res.body.id)

    const get = await request(app).get(`/api/v1/owner/campsites/${res.body.id}`).set('Authorization', `Bearer ${token}`)
    expect(get.body.photos).toEqual([])
  })

  test('listed campsite with 1 valid new photo -> 201, GET returns a real url, the file actually exists on Supabase', async () => {
    const { token, email } = await registerOwner('photo2')
    photoOwnerEmails.push(email)
    const res = await request(app)
      .post('/api/v1/owner/campsites')
      .set('Authorization', `Bearer ${token}`)
      .send({ ...validBody, listingStatus: 'listed', photos: [{ kind: 'new', data: validPngBase64(), isCover: true, sortOrder: 0 }] })
    expect(res.status).toBe(201)
    expect(res.body.skippedPhotos).toEqual([])
    photoCampsiteIds.push(res.body.id)

    const get = await request(app).get(`/api/v1/owner/campsites/${res.body.id}`).set('Authorization', `Bearer ${token}`)
    expect(get.body.photos).toHaveLength(1)
    const photo = get.body.photos[0] as { path: string; url: string }
    expect(photo.url).toBeTruthy()
    uploadedStoragePaths.push(photo.path)

    const fetched = await fetch(photo.url)
    expect(fetched.status).toBe(200)
  })

  test('listed campsite with 1 valid + 1 invalid new photo -> still 201, valid one saved, invalid one reported in skippedPhotos', async () => {
    const { token, email } = await registerOwner('photo3')
    photoOwnerEmails.push(email)
    const res = await request(app)
      .post('/api/v1/owner/campsites')
      .set('Authorization', `Bearer ${token}`)
      .send({
        ...validBody,
        listingStatus: 'listed',
        photos: [
          { kind: 'new', data: validPngBase64(), isCover: true, sortOrder: 0 },
          { kind: 'new', data: invalidPhotoBase64, isCover: false, sortOrder: 1 },
        ],
      })
    expect(res.status).toBe(201)
    expect(res.body.skippedPhotos).toEqual([{ index: 1, reason: expect.any(String) }])
    photoCampsiteIds.push(res.body.id)

    const get = await request(app).get(`/api/v1/owner/campsites/${res.body.id}`).set('Authorization', `Bearer ${token}`)
    expect(get.body.photos).toHaveLength(1)
    uploadedStoragePaths.push(get.body.photos[0].path)
  })

  test('listed campsite with a field error -> 400, and the photo is never uploaded to Supabase', async () => {
    const { token, email } = await registerOwner('photo4')
    photoOwnerEmails.push(email)
    const me = await request(app).get('/api/v1/me').set('Authorization', `Bearer ${token}`)
    const ownerAId = me.body.id as string
    const admin = createClient(env.SUPABASE_URL!, env.SUPABASE_SECRET_KEY!)
    const before = await admin.storage.from('campsite-photos').list(ownerAId)

    const res = await request(app)
      .post('/api/v1/owner/campsites')
      .set('Authorization', `Bearer ${token}`)
      .send({ ...validBody, name: '', listingStatus: 'listed', photos: [{ kind: 'new', data: validPngBase64(), isCover: true, sortOrder: 0 }] })
    expect(res.status).toBe(400)

    const after = await admin.storage.from('campsite-photos').list(ownerAId)
    expect(after.data?.length ?? 0).toBe(before.data?.length ?? 0)
  })

  test('editing a listed campsite to drop a real photo deletes it from Supabase Storage for real', async () => {
    // 4 real round-trips to Supabase cloud (create, GET, PUT, fetch) can exceed the 5s default.
    const { token, email } = await registerOwner('photo5')
    photoOwnerEmails.push(email)
    const create = await request(app)
      .post('/api/v1/owner/campsites')
      .set('Authorization', `Bearer ${token}`)
      .send({ ...validBody, listingStatus: 'listed', photos: [{ kind: 'new', data: validPngBase64(), isCover: true, sortOrder: 0 }] })
    expect(create.status).toBe(201)
    photoCampsiteIds.push(create.body.id)

    const get1 = await request(app).get(`/api/v1/owner/campsites/${create.body.id}`).set('Authorization', `Bearer ${token}`)
    const photoUrl = get1.body.photos[0].url as string

    const put = await request(app)
      .put(`/api/v1/owner/campsites/${create.body.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ ...validBody, listingStatus: 'listed', photos: [] })
    expect(put.status).toBe(200)

    // Supabase's public-object endpoint reports a missing file as HTTP 400 with a "404" error
    // body (NoSuchKey), not an HTTP 404 - this is real Supabase Storage behavior, not ours to fix.
    const fetched = await fetch(photoUrl)
    expect(fetched.status).toBe(400)
    expect((await fetched.json()).code).toBe('NoSuchKey')
  }, 15000)
})
