import request from 'supertest'
import { expect, test } from 'vitest'
import { app } from '../src/app.js'

test('GET /api/docs.json', async () => {
  const res = await request(app).get('/api/docs.json')
  expect(res.status).toBe(200)
  expect(res.body.openapi).toBe('3.0.3')
  expect(Object.keys(res.body.paths)).toEqual([
    '/health',
    '/api/v1/admin/dashboard',
    '/api/v1/admin/campsites',
    '/api/v1/admin/campsites/{id}',
    '/api/v1/admin/campsites/{id}/listing',
    '/api/v1/admin/users',
    '/api/v1/admin/users/{id}',
    '/api/v1/admin/reports',
    '/api/v1/admin/reports/{id}',
    '/api/v1/admin/reviews',
    '/api/v1/admin/reviews/{id}',
    '/api/v1/admin/verification',
    '/api/v1/admin/verification/{id}',
    '/api/v1/me',
    '/api/v1/auth/login',
    '/api/v1/auth/register',
    '/api/v1/auth/refresh',
    '/api/v1/auth/logout',
    '/api/v1/auth/forgot-password',
    '/api/v1/files/{bucket}/{path}',
    '/api/v1/auth/reset-password',
    '/api/v1/me/bookings',
    '/api/v1/me/bookings/{id}',
    '/api/v1/me/bookings/{id}/cancel',
    '/api/v1/me/bookings/{id}/arrive',
    '/api/v1/me/reviews',
    '/api/v1/me/reviews/{id}',
    '/api/v1/me/reports',
    '/api/v1/me/reports/{id}/withdraw',
    '/api/v1/me/favorites/ids',
    '/api/v1/me/favorites',
    '/api/v1/me/favorites/{campsiteId}',
    '/api/v1/campsites',
    '/api/v1/campsites/options',
    '/api/v1/campsites/home',
    '/api/v1/campsites/{id}',
    '/internal/tools/search-campsites',
    '/internal/tools/search-candidates',
    '/internal/tools/campsites/hydrate',
    '/internal/tools/campsites/{id}',
    '/internal/tools/campsites/{id}/availability',
    '/api/v1/owner/campsites',
    '/api/v1/owner/campsites/options',
    '/api/v1/owner/campsites/confirm-active',
    '/api/v1/owner/campsites/{id}/active',
    '/api/v1/owner/campsites/{id}',
    '/api/v1/owner/campsites/{id}/view',
    '/api/v1/owner/campsites/{id}/calendar',
    '/api/v1/owner/campsites/{id}/days/{date}',
    '/api/v1/bookings',
    '/api/v1/chat',
  ])
})

test('GET /api/docs serves the Swagger UI page', async () => {
  const res = await request(app).get('/api/docs/')
  expect(res.status).toBe(200)
  expect(res.text).toContain('swagger-ui')
})
