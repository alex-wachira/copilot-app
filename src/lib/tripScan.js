// ============================================================
// Trip Scan — send a screenshot of a gig-app trip summary to the
// trip-scan robot on Supabase (Gemini reads it). The driver always
// reviews the numbers before anything is saved.
// ============================================================

import { supabase } from './supabase'

// Shrink big photos so they upload fast on mobile data
async function toJpegBase64(file, maxSide = 1600) {
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url })
    const scale = Math.min(1, maxSide / Math.max(img.width, img.height))
    const c = document.createElement('canvas')
    c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale)
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
    return c.toDataURL('image/jpeg', 0.85).split(',')[1]
  } finally { URL.revokeObjectURL(url) }
}

export async function scanTripImage(file) {
  if (!file) throw new Error('No picture chosen.')
  let image
  try { image = await toJpegBase64(file) }
  catch { throw new Error("Couldn't open that picture. Try a normal screenshot (PNG or JPG).") }

  const { data, error } = await supabase.functions.invoke('trip-scan', { body: { image, mimeType: 'image/jpeg' } })
  if (!error && data?.trips) return { trips: data.trips, note: data.note }
  let msg = data?.error
  try { msg = msg || (await error?.context?.json())?.error } catch {}
  throw new Error(msg || 'Scan failed — check your connection and try again.')
}
