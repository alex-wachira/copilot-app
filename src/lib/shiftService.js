// ============================================================
// Shift Service
// Live shift tracking: clock in/out, trip logging mid-shift,
// real-time earnings per hour. Persists across refreshes.
// ============================================================

import { store } from './userStorage'

const SHIFT_KEY = 'copilot_active_shift'
const HISTORY_KEY = 'copilot_shift_history'
const DIRTY_KEY = 'copilot_sync_dirty'      // shift ids changed on this phone, not yet in the cloud
const DELETED_KEY = 'copilot_sync_deleted'  // trip/expense ids removed on this phone, to remove in the cloud
const HISTORY_LIMIT = 500                    // keep plenty on the phone (full year for taxes)

// Real ids that the database accepts (and that never clash between phones)
export const newId = () => (crypto.randomUUID ? crypto.randomUUID()
  : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16) }))

// ── Cloud sync hooks ─────────────────────────────────────────
let onChange = null
export function setShiftChangeListener(fn) { onChange = fn }

// Dirty shifts are stored as { shiftId: revision }. Every change bumps the
// revision, so a shift edited while an upload is in flight stays dirty and
// its newer data is uploaded on the next push instead of being dropped.
function readDirty() {
  try {
    const raw = JSON.parse(store.getItem(DIRTY_KEY) || '{}')
    if (Array.isArray(raw)) return Object.fromEntries(raw.map(id => [id, 1])) // older builds stored a plain list
    return raw && typeof raw === 'object' ? raw : {}
  } catch { return {} }
}
export function markDirty(shiftId) {
  try {
    const dirty = readDirty()
    dirty[shiftId] = (dirty[shiftId] || 0) + 1
    store.setItem(DIRTY_KEY, JSON.stringify(dirty))
  } catch (e) {
    console.error('Could not mark shift for cloud save:', e?.message || e)
  }
  onChange?.()
}
export function getDirtyIds() { return Object.keys(readDirty()) }
// Snapshot of { shiftId: revision } — pass it back to clearDirty after uploading
export function getDirtySnapshot() { return readDirty() }
// ids: an array clears those ids outright; a snapshot clears only shifts
// that have not changed since the snapshot was taken.
export function clearDirty(ids) {
  const dirty = readDirty()
  if (Array.isArray(ids)) ids.forEach(id => { delete dirty[id] })
  else for (const [id, rev] of Object.entries(ids || {})) if (dirty[id] === rev) delete dirty[id]
  store.setItem(DIRTY_KEY, JSON.stringify(dirty))
}

export function getPendingDeletes() {
  try { return JSON.parse(store.getItem(DELETED_KEY) || '[]') } catch { return [] }
}
export function clearPendingDeletes(done) {
  const ids = new Set(done.map(d => d.id))
  store.setItem(DELETED_KEY, JSON.stringify(getPendingDeletes().filter(d => !ids.has(d.id))))
}
function queueDelete(table, id) {
  const list = getPendingDeletes(); list.push({ table, id })
  store.setItem(DELETED_KEY, JSON.stringify(list))
}

// Find a shift (running or finished) and save a changed copy back
function editShift(shiftId, fn) {
  const active = getActiveShift()
  if (active?.id === shiftId) {
    const next = fn({ ...active, trips: [...active.trips], expenses: [...active.expenses] })
    store.setItem(SHIFT_KEY, JSON.stringify(next)); markDirty(shiftId); return next
  }
  const history = getShiftHistory()
  const i = history.findIndex(h => h.id === shiftId)
  if (i < 0) return null
  const next = fn({ ...history[i], trips: [...history[i].trips], expenses: [...history[i].expenses] })
  history[i] = next
  store.setItem(HISTORY_KEY, JSON.stringify(history)); markDirty(shiftId); return next
}

// Driver corrects a trip (e.g. to match the Uber app)
export function updateTrip(shiftId, tripId, changes) {
  return editShift(shiftId, s => ({ ...s, trips: s.trips.map(t => t.id === tripId ? {
    ...t,
    ...(changes.platform ? { platform: changes.platform } : {}),
    ...(changes.payout !== undefined ? { payout: Number(changes.payout) || 0 } : {}),
    ...(changes.tip !== undefined ? { tip: Number(changes.tip) || 0 } : {}),
    ...(changes.miles !== undefined ? { miles: Number(changes.miles) || 0 } : {}),
  } : t) }))
}
export function deleteTrip(shiftId, tripId) {
  queueDelete('trips', tripId)
  return editShift(shiftId, s => ({ ...s, trips: s.trips.filter(t => t.id !== tripId) }))
}

// Odometer readings (start / end of shift) — can be fixed later too
export function setOdometer(shiftId, { start, end }) {
  return editShift(shiftId, s => ({
    ...s,
    ...(start !== undefined ? { startingMileage: Number(start) || 0 } : {}),
    ...(end !== undefined ? { endingMileage: Number(end) || 0 } : {}),
  }))
}

// Miles actually driven this shift: odometer if both readings make sense, else trip miles
export function drivenMiles(shift) {
  const tripMiles = (shift?.trips || []).reduce((s, t) => s + (t.miles || 0), 0)
  const a = Number(shift?.startingMileage) || 0, b = Number(shift?.endingMileage) || 0
  const odo = b - a
  if (a > 0 && b > 0 && odo >= tripMiles && odo < 1500) return { miles: odo, source: 'odometer', tripMiles }
  return { miles: tripMiles, source: 'trips', tripMiles }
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
    ...(trip.source ? { source: trip.source } : {}),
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
  // Save to history first. If that fails (e.g. storage full) let the error
  // surface and keep the shift active — never delete a shift we couldn't save.
  const history = getShiftHistory()
  history.unshift(shift)
  store.setItem(HISTORY_KEY, JSON.stringify(history.slice(0, HISTORY_LIMIT)))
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
  const driven        = drivenMiles(shift)

  // IRS mileage-based vehicle cost estimate ($0.725/mi covers gas + wear) — on ALL miles driven
  const vehicleCost = driven.miles * 0.725
  const netEarnings = grossEarnings - totalExpenses

  return {
    hoursElapsed,
    elapsedLabel: formatElapsed(now - start),
    tripCount: shift.trips.length,
    grossEarnings: round2(grossEarnings),
    totalTips: round2(totalTips),
    totalMiles: round2(totalMiles),
    drivenMiles: round2(driven.miles),
    deadMiles: driven.source === 'odometer' ? round2(Math.max(0, driven.miles - totalMiles)) : null,
    milesSource: driven.source,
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
  { id: 'streak_5',      emoji: '🔥', label: '5-Day Streak',     desc: 'Drive 5 days in a row',                check: (h) => longestStreak(h) >= 5 },
  { id: 'century',       emoji: '💯', label: 'Century Club',     desc: 'Earn $100+ in one shift',              check: (h) => h.some(s => computeShiftStats(s)?.grossEarnings >= 100) },
  { id: 'road_warrior',  emoji: '🛣️', label: 'Road Warrior',     desc: 'Drive 100+ miles in one shift',        check: (h) => h.some(s => computeShiftStats(s)?.totalMiles >= 100) },
  { id: 'rate_master',   emoji: '⚡', label: 'Rate Master',      desc: 'Hit $30+/hr gross in a shift',          check: (h) => h.some(s => computeShiftStats(s)?.grossPerHour >= 30) },
  { id: 'ten_shifts',    emoji: '🏆', label: 'Consistent',       desc: 'Complete 10 tracked shifts',           check: (h) => h.length >= 10 },
  { id: 'tip_magnet',    emoji: '💰', label: 'Tip Magnet',       desc: 'Collect $50+ tips in one shift',       check: (h) => h.some(s => computeShiftStats(s)?.totalTips >= 50) },
  { id: 'marathon',      emoji: '🏃', label: 'Marathon',         desc: 'Work an 8+ hour shift',                check: (h) => h.some(s => computeShiftStats(s)?.hoursElapsed >= 8) },
]

// Longest run of consecutive calendar days with at least one shift
export function longestStreak(history) {
  const days = [...new Set(history.map(s => { const d = new Date(s.startTime); d.setHours(0, 0, 0, 0); return d.getTime() }))].sort((a, b) => a - b)
  let best = 0, run = 0, prev = null
  for (const t of days) {
    const next = prev && new Date(prev); next?.setDate(next.getDate() + 1)
    run = next && next.getTime() === t ? run + 1 : 1
    best = Math.max(best, run); prev = t
  }
  return best
}

export function getUnlockedAchievements() {
  const history = getShiftHistory()
  return ACHIEVEMENTS.map(a => ({ ...a, unlocked: a.check(history) }))
}
