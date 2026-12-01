import request from 'supertest'
import { expect, test, vi } from 'vitest'
import { app } from '../src/app.js'

const { query } = vi.hoisted(() => ({ query: vi.fn() }))

vi.mock('../src/db/pool.js', () => ({ pool: { query } }))
vi.mock('../src/middleware/auth.js', () => ({
  auth: (req: import('express').Request, res: import('express').Response, next: import('express').NextFunction) => {
    const role = req.get('Authorization')
    if (role !== 'admin' && role !== 'owner') {
      res.status(401).json({ error: 'unauthorized' })
      return
    }
    req.user = { id: 'test-user', role, status: 'active', fullName: 'Test user' }
    next()
  },
}))

test('only Admin can query the dashboard', async () => {
  const dashboard = '/api/v1/admin/dashboard'
  expect((await request(app).get(dashboard)).status).toBe(401)
  expect((await request(app).get(dashboard).set('Authorization', 'owner')).status).toBe(403)
  expect(query).not.toHaveBeenCalled()

  query.mockResolvedValueOnce({
    rows: [{
      users: 4, campers: 2, owners: 1, sites: 2, approved: 1,
      pendingVerifications: 1, openReports: 1, flaggedReviews: 0, draftAnnouncements: 0,
      oldestVerification: null, latestReport: { cat: 'inaccurate_info', site: 'Test site' },
      chart: [['Sep', 0], ['Oct', 3]], bookingCounts: { pending: 1, confirmed: 2 }, activity: [],
    }],
  })

  const res = await request(app).get(dashboard).set('Authorization', 'admin')
  expect(res.status).toBe(200)
  expect(res.body.bookings).toBe(3)
  expect(res.body.bookingStatus).toEqual(expect.arrayContaining([
    expect.objectContaining({ label: 'Pending', n: 1, pct: 33 }),
    expect.objectContaining({ label: 'Confirmed', n: 2, pct: 67 }),
    expect.objectContaining({ label: 'Completed', n: 0, pct: 0 }),
  ]))
  expect(res.body.latestReport.cat).toBe('Inaccurate information')
})
