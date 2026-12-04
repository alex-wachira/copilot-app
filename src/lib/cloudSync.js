// ============================================================
// Cloud Sync — shifts, trips and expenses saved to Supabase
//
// How it works (local-first):
//  • The phone saves instantly, so the app works with no signal.
//  • Every change marks that shift "dirty"; a few seconds later
//    it is copied to the cloud. If offline, it retries when the
//    connection returns or the app is opened again.
//  • On sign-in: upload anything not yet saved, then download
//    everything — so a new phone or cleared browser gets it all back.
// ============================================================

import { supabase } from './supabase'
import { store } from './userStorage'
import {
  getActiveShift, getShiftHistory, replaceLocalData,
  getDirtyIds, clearDirty, markDirty, newId, setShiftChangeListener,
  getPendingDeletes, clearPendingDeletes,
} from './shiftService'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const PLATFORM_OK = ['uber', 'lyft', 'doordash', 'ubereats', 'grubhub', 'instacart', 'other']
const MIGRATED_KEY = 'copilot_cloud_migrated'

let userId = null
let timer = null
let running = null
let status = 'idle'          // idle | saving | saved | offline | error
const listeners = new Set()

export function onSyncStatus(fn) { listeners.add(fn); fn(status); return () => listeners.delete(fn) }
function setStatus(s) { status = s; listeners.forEach(fn => fn(s)) }

// ── Start / stop with sign-in ─────────────────────────────────
export async function startCloudSync(id) {
  userId = id
  setShiftChangeListener(() => schedulePush())
  window.addEventListener('online', schedulePush)
  upgradeOldIds()
  return syncNow()
}

export function stopCloudSync() {
  userId = null
  clearTimeout(timer)
  setShiftChangeListener(null)
  window.removeEventListener('online', schedulePush)
  setStatus('idle')
}

function schedulePush() {
  clearTimeout(timer)
  timer = setTimeout(() => { pushDirty().catch(() => {}) }, 2000)
}

// Full sync: upload, then download. Returns true if the local data changed.
export async function syncNow() {
  if (!userId) return false
  await pushDirty()
  return pullAll()
}

// ── Old builds used ids like "shift_1732…" — give them real ids once ──
function upgradeOldIds() {
  if (store.getItem(MIGRATED_KEY)) return
  const fix = (shift) => {
    const s = { ...shift, trips: [...(shift.trips || [])], expenses: [...(shift.expenses || [])] }
    if (!UUID.test(s.id)) s.id = newId()
    s.trips = s.trips.map(t => UUID.test(t.id) ? t : { ...t, id: newId() })
    s.expenses = s.expenses.map(e => UUID.test(e.id) ? e : { ...e, id: newId() })
    return s
  }
  const active = getActiveShift()
  const history = getShiftHistory().map(fix)
  const fixedActive = active ? fix(active) : null
  replaceLocalData({ active: fixedActive, history })
  // Everything already on this phone needs to go up to the cloud once
  ;[fixedActive, ...history].filter(Boolean).forEach(s => markDirty(s.id))
  store.setItem(MIGRATED_KEY, '1')
}

// ── Upload ───────────────────────────────────────────────────
async function pushDirty() {
  if (!userId) return
  if (running) return running
  running = (async () => {
    const dirty = getDirtyIds()
    const deletes = getPendingDeletes()
    if (!dirty.length && !deletes.length) { setStatus('saved'); return }
    if (!navigator.onLine) { setStatus('offline'); return }
    setStatus('saving')
    const all = [getActiveShift(), ...getShiftHistory()].filter(Boolean)
    const shifts = all.filter(s => dirty.includes(s.id))
    try {
      for (const table of ['trips', 'expenses']) {
        const ids = deletes.filter(d => d.table === table).map(d => d.id)
        if (ids.length) {
          const { error } = await supabase.from(table).delete().in('id', ids)
          if (error) throw error
        }
      }
      clearPendingDeletes(deletes)
      for (const s of shifts) await pushShift(s)
      // ids that are dirty but no longer exist locally can't be uploaded — drop them
      clearDirty(dirty)
      setStatus(getDirtyIds().length ? 'saving' : 'saved')
    } catch (e) {
      console.error('Cloud save failed:', e?.message || e)
      setStatus(navigator.onLine ? 'error' : 'offline')
    }
  })().finally(() => { running = null })
  return running
}

async function pushShift(s) {
  const { error: e1 } = await supabase.from('shifts').upsert({
    id: s.id,
    user_id: userId,
    start_time: s.startTime,
    end_time: s.endTime || null,
    starting_mileage: s.startingMileage || null,
    ending_mileage: s.endingMileage || null,
  })
  if (e1) throw e1

  if (s.trips?.length) {
    const { error } = await supabase.from('trips').upsert(s.trips.map(t => ({
      id: t.id,
      user_id: userId,
      shift_id: s.id,
      platform: PLATFORM_OK.includes(t.platform) ? t.platform : 'other',
      base_fare: t.payout || 0,
      tip_amount: t.tip || 0,
      gross_payout: (t.payout || 0) + (t.tip || 0),
      total_miles: t.miles || 0,
      started_at: t.loggedAt || s.startTime,
      completed_at: t.loggedAt || s.startTime,
      status: 'completed',
    })))
    if (error) throw error
  }

  if (s.expenses?.length) {
    const { error } = await supabase.from('expenses').upsert(s.expenses.map(e => ({
      id: e.id,
      user_id: userId,
      shift_id: s.id,
      category: e.category || 'other',
      amount: e.amount || 0,
      date: (e.loggedAt || s.startTime).slice(0, 10),
      created_at: e.loggedAt || s.startTime,
    })))
    if (error) throw error
  }
}

// ── Download ─────────────────────────────────────────────────
async function pullAll() {
  if (!userId || !navigator.onLine) return false
  const { data, error } = await supabase
    .from('shifts')
    .select('id, start_time, end_time, starting_mileage, ending_mileage, trips(id, platform, base_fare, tip_amount, total_miles, started_at), expenses(id, category, amount, created_at)')
    .eq('user_id', userId)
    .order('start_time', { ascending: false })
    .limit(500)
  if (error) { console.error('Cloud load failed:', error.message); setStatus('error'); return false }

  const cloud = (data || []).map(r => ({
    id: r.id,
    startTime: r.start_time,
    endTime: r.end_time || undefined,
    startingMileage: Number(r.starting_mileage) || 0,
    endingMileage: Number(r.ending_mileage) || 0,
    trips: (r.trips || [])
      .map(t => ({ id: t.id, platform: t.platform, payout: Number(t.base_fare) || 0, tip: Number(t.tip_amount) || 0, miles: Number(t.total_miles) || 0, loggedAt: t.started_at }))
      .sort((a, b) => new Date(a.loggedAt) - new Date(b.loggedAt)),
    expenses: (r.expenses || [])
      .map(e => ({ id: e.id, category: e.category, amount: Number(e.amount) || 0, loggedAt: e.created_at }))
      .sort((a, b) => new Date(a.loggedAt) - new Date(b.loggedAt)),
  }))

  // Trips removed on this phone but not yet removed in the cloud stay hidden
  const gone = new Set(getPendingDeletes().map(d => d.id))
  for (const s of cloud) { s.trips = s.trips.filter(t => !gone.has(t.id)); s.expenses = s.expenses.filter(e => !gone.has(e.id)) }

  // Anything still waiting to upload wins over the cloud copy
  const pending = new Set(getDirtyIds())
  const localActive = getActiveShift()
  const local = [localActive, ...getShiftHistory()].filter(Boolean)
  const byId = new Map(cloud.map(s => [s.id, s]))
  for (const s of local) if (pending.has(s.id) || !byId.has(s.id)) byId.set(s.id, s)

  const merged = [...byId.values()]
  // The open shift: this phone's, or one started on another phone
  const active = localActive && byId.get(localActive.id) && !byId.get(localActive.id).endTime
    ? byId.get(localActive.id)
    : merged.filter(s => !s.endTime).sort((a, b) => new Date(b.startTime) - new Date(a.startTime))[0] || null
  const history = merged
    .filter(s => s.endTime)
    .sort((a, b) => new Date(b.startTime) - new Date(a.startTime))

  const before = JSON.stringify([getActiveShift(), getShiftHistory()])
  replaceLocalData({ active, history })
  const changed = before !== JSON.stringify([getActiveShift(), getShiftHistory()])
  setStatus(getDirtyIds().length ? 'saving' : 'saved')
  return changed
}
