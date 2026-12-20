/* global process */
import { describe, it, expect, vi, beforeEach } from 'vitest'

// A pretend Supabase database, so the tests never touch the real one
const db = { shifts: new Map(), trips: new Map(), expenses: new Map() }
const net = { fail: false, onUpsert: null, rejectPlatform: null }
vi.mock('../src/lib/supabase', () => {
  const from = (table) => {
    const st = {}
    const api = {
      upsert(rows) {
        if (net.fail) return Promise.resolve({ error: { message: 'network' } })
        const list = Array.isArray(rows) ? rows : [rows]
        if (net.rejectPlatform && list.some(r => r.platform === net.rejectPlatform)) {
          return Promise.resolve({ error: { message: 'invalid input value for enum platform_enum' } })
        }
        net.onUpsert?.(table, list)
        ;(Array.isArray(rows) ? rows : [rows]).forEach(r => db[table].set(r.id, { ...db[table].get(r.id), ...r }))
        return Promise.resolve({ error: null })
      },
      delete() { return { in(_c, ids) { ids.forEach(id => db[table].delete(id)); return Promise.resolve({ error: null }) } } },
      select() { return api }, order() { return api },
      eq(c, v) { st.eq = [c, v]; return api },
      limit() {
        const rows = [...db.shifts.values()].filter(s => s[st.eq[0]] === st.eq[1]).map(s => ({
          ...s,
          trips: [...db.trips.values()].filter(t => t.shift_id === s.id),
          expenses: [...db.expenses.values()].filter(e => e.shift_id === s.id),
        }))
        return Promise.resolve({ data: rows, error: null })
      },
    }
    return api
  }
  return { supabase: { from } }
})

const { startCloudSync, stopCloudSync, syncNow } = await import('../src/lib/cloudSync')
const ss = await import('../src/lib/shiftService')
const { setStorageUser } = await import('../src/lib/userStorage')

function newPhone(user) { stopCloudSync(); localStorage.clear(); setStorageUser(user) }

beforeEach(() => {
  db.shifts.clear(); db.trips.clear(); db.expenses.clear(); net.fail = false; net.onUpsert = null; net.rejectPlatform = null
  Object.defineProperty(navigator, 'onLine', { value: true, configurable: true })
  stopCloudSync()
})

describe('shifts saved to the cloud', () => {
  it('uploads trips with the right money and miles', async () => {
    await startCloudSync('u1')
    ss.startShift(1000)
    ss.logTripToShift({ platform: 'uber', payout: 14, tip: 3, miles: 6 })
    ss.endShift(1030)
    await syncNow()
    const trip = [...db.trips.values()][0]
    expect(trip.gross_payout).toBe(17)
    expect(trip.base_fare).toBe(14)
    expect(trip.tip_amount).toBe(3)
    expect([...db.shifts.values()][0].ending_mileage).toBe(1030)
  })

  it('a new phone gets the whole history back', async () => {
    await startCloudSync('u1')
    ss.startShift(); ss.logTripToShift({ platform: 'lyft', payout: 10, tip: 2, miles: 4 }); ss.endShift()
    await syncNow()
    newPhone('u1')
    await startCloudSync('u1')
    expect(ss.getShiftHistory()).toHaveLength(1)
    expect(ss.getShiftHistory()[0].trips[0]).toMatchObject({ platform: 'lyft', payout: 10, tip: 2, miles: 4 })
  })

  it('a shift started on one phone can be ended on another', async () => {
    await startCloudSync('u1')
    ss.startShift(); ss.logTripToShift({ platform: 'uber', payout: 9, tip: 0, miles: 3 })
    await syncNow()
    newPhone('u1'); await startCloudSync('u1')
    expect(ss.getActiveShift()?.trips).toHaveLength(1)
    ss.endShift(); await syncNow()
    expect([...db.shifts.values()].every(s => s.end_time)).toBe(true)
  })

  it('offline: keeps data on the phone, saves when back online', async () => {
    await startCloudSync('u1')
    net.fail = true
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true })
    ss.startShift(); ss.logTripToShift({ platform: 'uber', payout: 7, tip: 1, miles: 2 }); ss.endShift()
    await syncNow()
    expect(db.trips.size).toBe(0)
    expect(ss.getDirtyIds()).toHaveLength(1)
    net.fail = false
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true })
    await syncNow()
    expect(db.trips.size).toBe(1)
    expect(ss.getDirtyIds()).toHaveLength(0)
  })

  it('a deleted trip is removed from the cloud too', async () => {
    await startCloudSync('u1')
    const s = ss.startShift()
    const withTrip = ss.logTripToShift({ platform: 'uber', payout: 99, tip: 0, miles: 1 })
    await syncNow()
    expect(db.trips.size).toBe(1)
    ss.deleteTrip(s.id, withTrip.trips[0].id)
    await syncNow()
    expect(db.trips.size).toBe(0)
  })

  it("another driver on the same phone never sees the first driver's shifts", async () => {
    await startCloudSync('u1')
    ss.startShift(); ss.logTripToShift({ platform: 'uber', payout: 10, tip: 0, miles: 1 }); ss.endShift()
    await syncNow()
    stopCloudSync(); setStorageUser('u2'); await startCloudSync('u2')
    expect(ss.getShiftHistory()).toHaveLength(0)
    expect(ss.getActiveShift()).toBeNull()
  })
  it('saves trips from the newer gig apps (Instacart, Amazon Flex…)', async () => {
    await startCloudSync('u1')
    ss.startShift()
    ss.logTripToShift({ platform: 'instacart', payout: 18, tip: 6, miles: 7 })
    ss.logTripToShift({ platform: 'amazonflex', payout: 72, tip: 0, miles: 40 })
    ss.endShift(); await syncNow()
    expect([...db.trips.values()].map(t => t.platform).sort()).toEqual(['amazonflex', 'instacart'])
  })

  it('a trip logged while an upload is in flight is not lost', async () => {
    await startCloudSync('u1')
    const s = ss.startShift()
    let injected = false
    net.onUpsert = (table) => {
      if (table === 'shifts' && !injected) { injected = true; ss.logTripToShift({ platform: 'uber', payout: 11, tip: 2, miles: 3 }) }
    }
    await syncNow()
    // the shift changed mid-upload, so it must still be waiting to upload
    expect(ss.getDirtyIds()).toContain(s.id)
    net.onUpsert = null
    await syncNow()
    expect(db.trips.size).toBe(1)
    expect(ss.getDirtyIds()).toHaveLength(0)
  })

  it('one shift the database rejects does not block the other shifts', async () => {
    await startCloudSync('u1')
    net.rejectPlatform = 'roadie'
    ss.startShift(); ss.logTripToShift({ platform: 'roadie', payout: 20, tip: 0, miles: 10 }); const bad = ss.endShift()
    ss.startShift(); ss.logTripToShift({ platform: 'uber', payout: 8, tip: 1, miles: 2 }); const good = ss.endShift()
    await syncNow()
    expect([...db.trips.values()].map(t => t.platform)).toEqual(['uber'])
    expect(ss.getDirtyIds()).toEqual([bad.id])
    expect(ss.getDirtyIds()).not.toContain(good.id)
  })

  it('signing out mid-upload never writes into the next driver\'s storage', async () => {
    await startCloudSync('u1')
    ss.startShift(); ss.logTripToShift({ platform: 'uber', payout: 10, tip: 0, miles: 1 }); ss.endShift()
    net.onUpsert = (table) => { if (table === 'shifts') { stopCloudSync(); setStorageUser('u2') } }
    await syncNow()
    net.onUpsert = null
    // rows that did go up belong to u1, never to nobody / u2
    expect([...db.shifts.values()].every(r => r.user_id === 'u1')).toBe(true)
    expect(ss.getShiftHistory()).toHaveLength(0)
    expect(localStorage.getItem('copilot_sync_dirty:u2')).toBeNull()
  })

  it('every app in platforms.js is allowed by the database platform list', async () => {
    const { readFileSync } = await import('node:fs')
    const { PLATFORMS } = await import('../src/lib/platforms')
    const sql = readFileSync(`${process.cwd()}/supabase-schema.sql`, 'utf8')
    const enumBody = sql.match(/platform_enum as enum \(([^)]*)\)/)[1]
    const allowed = [...enumBody.matchAll(/'([a-z]+)'/g)].map(m => m[1])
    expect(Object.keys(PLATFORMS).filter(id => !allowed.includes(id))).toEqual([])
  })
})
