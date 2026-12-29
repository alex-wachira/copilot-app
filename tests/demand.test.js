import { describe, it, expect } from 'vitest'
import { demandNow, isMilitaryAirfield } from '../src/lib/placesService'

// Fixed dates so the test gives the same answer every day (Dec 2026)
const fri11pm = new Date(2026, 11, 4, 23, 0)
const wed8am  = new Date(2026, 11, 2, 8, 0)
const wed3am  = new Date(2026, 11, 2, 3, 0)
const tue12pm = new Date(2026, 11, 1, 12, 0)

describe('demand rules on the map and planner', () => {
  it('bars are busy late on Friday', () => expect(demandNow('nightlife', fri11pm)).toBe('high'))
  it('downtown is busy on a weekday commute', () => expect(demandNow('downtown', wed8am)).toBe('high'))
  it('downtown is quiet at 3am', () => expect(demandNow('downtown', wed3am)).toBe('low'))
  it('restaurants are busy at lunch', () => expect(demandNow('food', tue12pm)).toBe('high'))
})

describe('airport filter', () => {
  it('keeps passenger airports whose names start with "Fort"', () => {
    expect(isMilitaryAirfield('Fort Lauderdale-Hollywood International Airport')).toBe(false)
    expect(isMilitaryAirfield('Fort Wayne International Airport')).toBe(false)
    expect(isMilitaryAirfield("Chicago O'Hare International Airport")).toBe(false)
    expect(isMilitaryAirfield(undefined)).toBe(false)
  })
  it('drops military fields', () => {
    expect(isMilitaryAirfield('Scott Air Force Base')).toBe(true)
    expect(isMilitaryAirfield('Dover AFB')).toBe(true)
    expect(isMilitaryAirfield('Joint Base Andrews')).toBe(true)
    expect(isMilitaryAirfield('Army Aviation Support Facility')).toBe(true)
  })
})
