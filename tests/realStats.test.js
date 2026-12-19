/* global process */
import { describe, it, expect } from 'vitest'
import { periodStats, taxSummary, insights, aiSummary, IRS_MILEAGE_RATE } from '../src/lib/realStats'
import { makeShift, saveHistory } from './helpers'

describe('numbers shown on Home / Earnings / Taxes', () => {
  it('shows zeros — not made-up numbers — when nothing is logged', () => {
    const today = periodStats('today')
    expect(today.gross).toBe(0)
    expect(today.jobs).toBe(0)
    expect(today.perHour).toBeNull()
    expect(insights()).toBeNull()
    expect(aiSummary({ weeklyGoal: 1000 })).toMatch(/NO LOGGED DATA/)
  })

  it('adds up today correctly, by app', () => {
    saveHistory([makeShift({ hours: 2, trips: [['uber', 12, 3, 5], ['doordash', 8, 4, 3]] })])
    expect(periodStats('today').gross).toBe(27)
    expect(periodStats('today', 'uber').gross).toBe(15)
    expect(periodStats('today', 'lyft').jobs).toBe(0)
  })

  it('uses the 2026 IRS rate of 72.5¢ per mile', () => {
    expect(IRS_MILEAGE_RATE).toBe(0.725)
  })

  it('tax deduction counts odometer miles (incl. dead miles) plus tolls & parking, not gas', () => {
    const year = new Date().getFullYear()
    saveHistory([makeShift({
      start: new Date(year, 0, 10, 9).toISOString(), hours: 4,
      startOdo: 1000, endOdo: 1100,
      trips: [['uber', 100, 0, 60]],
      expenses: [['tolls', 5], ['parking', 3], ['fuel', 40]],
    })])
    const t = taxSummary(undefined, new Date(year, 1, 1))
    expect(t.miles).toBe(100)                       // odometer, not the 60 trip miles
    expect(t.mileage).toBe(72.5)
    expect(t.tollsParking).toBe(8)                  // gas is covered by the mileage rate
    expect(t.deductions).toBe(80.5)
    expect(t.net).toBe(19.5)
    expect(t.nextQuarter).toBe('Q1')
  })

  it('profit never goes below zero', () => {
    const year = new Date().getFullYear()
    saveHistory([makeShift({ start: new Date(year, 0, 5, 9).toISOString(), trips: [['uber', 5, 0, 50]] })])
    expect(taxSummary(undefined, new Date(year, 1, 1)).net).toBe(0)
  })
})

describe('week bars around a clock change', () => {
  it('a late-Sunday trip in the week clocks fall back still lands on Sunday', async () => {
    const { vi } = await import('vitest')
    const prevTZ = process.env.TZ
    process.env.TZ = 'America/New_York'
    vi.useFakeTimers(); vi.setSystemTime(new Date('2026-11-01T23:55:00-05:00')) // Sun Nov 1, after DST ended
    try {
      const { weekBars } = await import('../src/lib/realStats')
      const shift = makeShift({ start: '2026-11-01T22:00:00-05:00', end: '2026-11-01T23:50:00-05:00', trips: [['uber', 30, 5, 8]] })
      shift.trips[0].loggedAt = '2026-11-01T23:40:00-05:00'
      const bars = weekBars([shift])
      expect(bars.find(b => b.label === 'Sun').val).toBe(35)
    } finally { vi.useRealTimers(); process.env.TZ = prevTZ }
  })
})

describe('5-day streak achievement', () => {
  it('needs 5 consecutive days, not just any history', async () => {
    const { longestStreak } = await import('../src/lib/shiftService')
    const on = (d) => makeShift({ start: `2026-03-${d}T15:00:00`, hours: 2 })
    expect(longestStreak([on('02'), on('03'), on('05')])).toBe(2)
    expect(longestStreak([on('02'), on('03'), on('04'), on('05'), on('06')])).toBe(5)
    expect(longestStreak([])).toBe(0)
  })
})
