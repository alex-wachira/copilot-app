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
