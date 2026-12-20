import { describe, it, expect } from 'vitest'
import {
  startShift, logTripToShift, logExpenseToShift, endShift, getActiveShift, getShiftHistory,
  computeShiftStats, updateTrip, deleteTrip, setOdometer, drivenMiles, getDirtyIds, getPendingDeletes,
} from '../src/lib/shiftService'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

describe('shift tracking', () => {
  it('logs trips and adds up earnings', () => {
    const s = startShift(48200)
    expect(s.id).toMatch(UUID)
    logTripToShift({ platform: 'uber', payout: '12.50', tip: '3', miles: '6' })
    logTripToShift({ platform: 'lyft', payout: '8', tip: '', miles: '2.5' })
    const st = computeShiftStats(getActiveShift())
    expect(st.tripCount).toBe(2)
    expect(st.grossEarnings).toBe(23.5)
    expect(st.totalTips).toBe(3)
    expect(st.totalMiles).toBe(8.5)
  })

  it('ending a shift moves it to history and marks it for cloud save', () => {
    const s = startShift()
    logExpenseToShift({ category: 'tolls', amount: '2.25' })
    endShift()
    expect(getActiveShift()).toBeNull()
    expect(getShiftHistory()[0].id).toBe(s.id)
    expect(getShiftHistory()[0].expenses[0].amount).toBe(2.25)
    expect(getDirtyIds()).toContain(s.id)
  })

  it('odometer gives all miles driven, including dead miles', () => {
    startShift(48200)
    logTripToShift({ platform: 'uber', payout: 10, tip: 0, miles: 5 })
    const st = computeShiftStats(endShift(48260))
    expect(st.drivenMiles).toBe(60)
    expect(st.deadMiles).toBe(55)
    expect(st.milesSource).toBe('odometer')
  })

  it('ignores an impossible odometer and falls back to trip miles', () => {
    startShift(50000)
    logTripToShift({ platform: 'uber', payout: 10, tip: 0, miles: 3 })
    const ended = endShift(49000) // lower than start = typo
    expect(drivenMiles(ended)).toMatchObject({ miles: 3, source: 'trips' })
  })

  it('driver can fix a trip and delete a wrong one', () => {
    const s = startShift()
    logTripToShift({ platform: 'uber', payout: 10, tip: 0, miles: 5 })
    const withTwo = logTripToShift({ platform: 'uber', payout: 99, tip: 0, miles: 1 })
    updateTrip(s.id, withTwo.trips[0].id, { payout: 12, tip: 2 })
    deleteTrip(s.id, withTwo.trips[1].id)
    const st = computeShiftStats(getActiveShift())
    expect(st.tripCount).toBe(1)
    expect(st.grossEarnings).toBe(14)
    expect(getPendingDeletes()).toEqual([{ table: 'trips', id: withTwo.trips[1].id }])
  })

  it('odometer can be added to a past shift', () => {
    startShift(); logTripToShift({ platform: 'uber', payout: 10, tip: 0, miles: 4 })
    const ended = endShift()
    setOdometer(ended.id, { start: 1000, end: 1030 })
    expect(computeShiftStats(getShiftHistory()[0]).drivenMiles).toBe(30)
  })
})

describe('cloud-save bookkeeping', () => {
  it('reads the dirty list saved by older builds', async () => {
    const { getDirtyIds } = await import('../src/lib/shiftService')
    localStorage.setItem('copilot_sync_dirty:u1', JSON.stringify(['a', 'b']))
    expect(getDirtyIds().sort()).toEqual(['a', 'b'])
  })
  it('ending a shift keeps it active if it cannot be saved', async () => {
    const { startShift, endShift, getActiveShift } = await import('../src/lib/shiftService')
    const s = startShift(100)
    const orig = Storage.prototype.setItem
    Storage.prototype.setItem = function (k, v) { if (k.startsWith('copilot_shift_history')) throw new Error('QuotaExceeded'); return orig.call(this, k, v) }
    try { expect(() => endShift(120)).toThrow() } finally { Storage.prototype.setItem = orig }
    expect(getActiveShift()?.id).toBe(s.id)
  })
})
