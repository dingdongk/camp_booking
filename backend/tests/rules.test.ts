import { describe, expect, test } from 'vitest'
import { assertStatusChange, nightsBetween, totalPrice, vnToday, type Actor, type BookingFacts } from '../src/modules/bookings/rules.js'

const camper: Actor = { id: 'c1', role: 'camper' }
const otherCamper: Actor = { id: 'c2', role: 'camper' }
const owner: Actor = { id: 'o1', role: 'owner' }
const otherOwner: Actor = { id: 'o2', role: 'owner' }
const admin: Actor = { id: 'a1', role: 'admin' }
const booking = (status: BookingFacts['status'], checkIn = '2026-12-10'): BookingFacts => ({ status, camperId: 'c1', ownerId: 'o1', checkIn })
const at = (iso: string) => new Date(iso)
const err = (fn: () => void) => {
  try { fn() } catch (e) { return (e as { status: number; code: string }) }
  return null
}

describe('dates and price', () => {
  test('Vietnam "today" is a day ahead of UTC between 00:00 and 07:00', () => {
    expect(vnToday(at('2026-11-24T23:30:00Z'))).toBe('2026-11-25')
    expect(vnToday(at('2026-11-24T16:59:00Z'))).toBe('2026-11-24')
  })
  test('price = nightly price x nights (not x guests)', () => {
    expect(nightsBetween('2026-12-10', '2026-12-12')).toBe(2)
    expect(totalPrice(450000, '2026-12-10', '2026-12-12')).toBe(900000)
  })
})

describe('status changes', () => {
  test('allowed path', () => {
    expect(err(() => assertStatusChange(booking('pending'), 'confirmed', owner))).toBeNull()
    expect(err(() => assertStatusChange(booking('pending'), 'rejected', owner))).toBeNull()
    expect(err(() => assertStatusChange(booking('checked_in'), 'completed', camper))).toBeNull()
  })
  test('invalid jumps -> 409', () => {
    expect(err(() => assertStatusChange(booking('pending'), 'completed', admin))?.code).toBe('invalid_status_change')
    expect(err(() => assertStatusChange(booking('cancelled'), 'confirmed', owner))?.status).toBe(409)
  })
  test('who may do what -> 403', () => {
    expect(err(() => assertStatusChange(booking('pending'), 'confirmed', camper))?.status).toBe(403)
    expect(err(() => assertStatusChange(booking('pending'), 'confirmed', otherOwner))?.status).toBe(403)
    expect(err(() => assertStatusChange(booking('pending'), 'cancelled', otherCamper))?.status).toBe(403)
    expect(err(() => assertStatusChange(booking('checked_in'), 'completed', owner))?.status).toBe(403)
  })
  test('only the system cancels an arrived booking (no-show)', () => {
    expect(err(() => assertStatusChange(booking('arrived'), 'cancelled', owner))?.status).toBe(409)
    expect(err(() => assertStatusChange(booking('arrived'), 'cancelled', 'system'))).toBeNull()
  })
  test('check-in only from the arrival day (Vietnam time)', () => {
    const b = booking('confirmed', '2026-12-10')
    expect(err(() => assertStatusChange(b, 'checked_in', owner, at('2026-12-09T16:00:00Z')))?.code).toBe('not_arrival_day')
    expect(err(() => assertStatusChange(b, 'checked_in', owner, at('2026-12-09T17:00:00Z')))).toBeNull() // 00:00 on the 10th in VN
    expect(err(() => assertStatusChange(b, 'arrived', camper, at('2026-12-01T00:00:00Z')))?.code).toBe('not_arrival_day')
  })
  test('camper cancels a confirmed booking only >= 24h before arrival', () => {
    const b = booking('confirmed', '2026-12-10') // arrival 00:00 VN = 2026-12-09T17:00Z; deadline 2026-12-08T17:00Z
    expect(err(() => assertStatusChange(b, 'cancelled', camper, at('2026-12-08T16:59:00Z')))).toBeNull()
    expect(err(() => assertStatusChange(b, 'cancelled', camper, at('2026-12-08T17:01:00Z')))?.code).toBe('too_late_to_cancel')
    expect(err(() => assertStatusChange(b, 'cancelled', owner, at('2026-12-09T10:00:00Z')))).toBeNull()
  })
})
