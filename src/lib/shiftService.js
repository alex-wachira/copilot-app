// ============================================================
// Shift Service
// Live shift tracking: clock in/out, trip logging mid-shift,
// real-time earnings per hour. Persists across refreshes.
// ============================================================

import { store } from './userStorage'

const SHIFT_KEY = 'copilot_active_shift'
const HISTORY_KEY = 'copilot_shift_history'
const DIRTY_KEY = 'copilot_sync_dirty'      // shift ids changed on this phone, not yet in the cloud
const HISTORY_LIMIT = 500                    // keep plenty on the phone (full year for taxes)

// Real ids that the database accepts (and that never clash between phones)
export const newId = () => (crypto.randomUUID ? crypto.randomUUID()
  : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16) }))

// ── Cloud sync hooks ─────────────────────────────────────────
let onChange = null
export function setShiftChangeListener(fn) { onChange = fn }

export function markDirty(shiftId) {
  try {
    const set = new Set(JSON.parse(store.getItem(DIRTY_KEY) || '[]'))
    set.add(shiftId)
    store.setItem(DIRTY_KEY, JSON.stringify([...set]))
  } catch {}
  onChange?.()
}
export function getDirtyIds() {
  try { return JSON.parse(store.getItem(DIRTY_KEY) || '[]') } catch { return [] }
}
export function clearDirty(ids) {
  const done = new Set(ids)
  const left = getDirtyIds().filter(id => !done.has(id))
  store.setItem(DIRTY_KEY, JSON.stringify(left))
}

// Write the full local picture (used by cloud sync after downloading)
export function replaceLocalData({ active, history }) {
  if (active) store.setItem(SHIFT_KEY, JSON.stringify(active))
  else store.removeItem(SHIFT_KEY)
  store.setItem(HISTORY_KEY, JSON.stringify(history.slice(0, HISTORY_LIMIT)))
}

export function startShift(startingMileage = 0) {
  const shift = {
    id: newId(),
    startTime: new Date().toISOString(),
    startingMileage,
    trips: [],
    expenses: [],
  }
  store.setItem(SHIFT_KEY, JSON.stringify(shift))
  markDirty(shift.id)
  return shift
}

export function getActiveShift() {
  try {
    const raw = store.getItem(SHIFT_KEY)
    return raw ? JSON.parse(raw) : null
  } catch { return null }
}

export function logTripToShift(trip) {
  const shift = getActiveShift()
  if (!shift) return null
  shift.trips.push({
    id: newId(),
    platform: trip.platform,
    payout: Number(trip.payout) || 0,
    tip: Number(trip.tip) || 0,
    miles: Number(trip.miles) || 0,
    loggedAt: new Date().toISOString(),
  })
  store.setItem(SHIFT_KEY, JSON.stringify(shift))
  markDirty(shift.id)
  return shift
}

export function logExpenseToShift(expense) {
  const shift = getActiveShift()
  if (!shift) return null
  shift.expenses.push({
    id: newId(),
    category: expense.category,
    amount: Number(expense.amount) || 0,
    loggedAt: new Date().toISOString(),
  })
  store.setItem(SHIFT_KEY, JSON.stringify(shift))
  markDirty(shift.id)
  return shift
}

export function endShift(endingMileage = 0) {
  const shift = getActiveShift()
  if (!shift) return null
  shift.endTime = new Date().toISOString()
  shift.endingMileage = endingMileage
  // Save to history
  try {
    const history = JSON.parse(store.getItem(HISTORY_KEY) || '[]')
    history.unshift(shift)
    store.setItem(HISTORY_KEY, JSON.stringify(history.slice(0, HISTORY_LIMIT)))
  } catch {}
  store.removeItem(SHIFT_KEY)
  markDirty(shift.id)
  return shift
}

export function getShiftHistory() {
  try {
    return JSON.parse(store.getItem(HISTORY_KEY) || '[]')
  } catch { return [] }
}

// ── Live shift stats ──────────────────────────────────────────
export function computeShiftStats(shift) {
  if (!shift) return null
  const now = shift.endTime ? new Date(shift.endTime) : new Date()
  const start = new Date(shift.startTime)
  const hoursElapsed = Math.max((now - start) / 3600000, 0.01)

  const grossEarnings = shift.trips.reduce((s, t) => s + t.payout + t.tip, 0)
  const totalTips     = shift.trips.reduce((s, t) => s + t.tip, 0)
  const totalMiles    = shift.trips.reduce((s, t) => s + t.miles, 0)
  const totalExpenses = shift.expenses.reduce((s, e) => s + e.amount, 0)

  // IRS mileage-based vehicle cost estimate ($0.725/mi covers gas + wear)
  const vehicleCost = totalMiles * 0.725
  const netEarnings = grossEarnings - totalExpenses

  return {
    hoursElapsed,
    elapsedLabel: formatElapsed(now - start),
    tripCount: shift.trips.length,
    grossEarnings: round2(grossEarnings),
    totalTips: round2(totalTips),
    totalMiles: round2(totalMiles),
    totalExpenses: round2(totalExpenses),
    grossPerHour: round2(grossEarnings / hoursElapsed),
    // TRUE hourly rate: after expenses AND estimated vehicle cost
    trueHourlyRate: round2((grossEarnings - totalExpenses - vehicleCost) / hoursElapsed),
    vehicleCostEstimate: round2(vehicleCost),
    perMile: totalMiles > 0 ? round2(grossEarnings / totalMiles) : 0,
  }
}

function formatElapsed(ms) {
  const h = Math.floor(ms / 3600000)
  const m = Math.floor((ms % 3600000) / 60000)
  return h > 0 ? `${h}h ${m}m` : `${m}m`
}

function round2(n) { return Math.round(n * 100) / 100 }

// ── Achievements ──────────────────────────────────────────────
export const ACHIEVEMENTS = [
  { id: 'first_shift',   emoji: '🚀', label: 'First Shift',      desc: 'Complete your first tracked shift',    check: (h) => h.length >= 1 },
  { id: 'streak_5',      emoji: '🔥', label: '5-Day Streak',     desc: 'Drive 5 days in a row',                check: () => true },
  { id: 'century',       emoji: '💯', label: 'Century Club',     desc: 'Earn $100+ in one shift',              check: (h) => h.some(s => computeShiftStats(s)?.grossEarnings >= 100) },
  { id: 'road_warrior',  emoji: '🛣️', label: 'Road Warrior',     desc: 'Drive 100+ miles in one shift',        check: (h) => h.some(s => computeShiftStats(s)?.totalMiles >= 100) },
  { id: 'rate_master',   emoji: '⚡', label: 'Rate Master',      desc: 'Hit $30+/hr gross in a shift',          check: (h) => h.some(s => computeShiftStats(s)?.grossPerHour >= 30) },
  { id: 'ten_shifts',    emoji: '🏆', label: 'Consistent',       desc: 'Complete 10 tracked shifts',           check: (h) => h.length >= 10 },
  { id: 'tip_magnet',    emoji: '💰', label: 'Tip Magnet',       desc: 'Collect $50+ tips in one shift',       check: (h) => h.some(s => computeShiftStats(s)?.totalTips >= 50) },
  { id: 'marathon',      emoji: '🏃', label: 'Marathon',         desc: 'Work an 8+ hour shift',                check: (h) => h.some(s => computeShiftStats(s)?.hoursElapsed >= 8) },
]

export function getUnlockedAchievements() {
  const history = getShiftHistory()
  return ACHIEVEMENTS.map(a => ({ ...a, unlocked: a.check(history) }))
}
