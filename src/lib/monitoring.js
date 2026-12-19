// ============================================================
// Monitoring — the crash alarm (Sentry)
// Sends an alert when the app breaks on someone's phone.
// Only runs when VITE_SENTRY_DSN is set in Vercel.
// Privacy: no emails, names, trip data or AI chats are sent —
// just the error, the screen, the browser, and a random user id.
// ============================================================

import * as Sentry from '@sentry/react'

const DSN = import.meta.env.VITE_SENTRY_DSN

// Login links carry secrets in the URL: Supabase puts recovery/magic-link
// tokens in the #hash and PKCE codes in ?code=…  Keep only origin + path.
const stripUrl = (u) => (typeof u === 'string' ? u.split(/[?#]/)[0] : u)

// Strip anything that could carry personal data before an error is sent
export function scrubEvent(event) {
  if (event.user) event.user = event.user.id ? { id: event.user.id } : undefined
  if (event.request) {
    delete event.request.cookies
    delete event.request.headers
    delete event.request.query_string
    delete event.request.data
    if (event.request.url) event.request.url = stripUrl(event.request.url)
  }
  if (Array.isArray(event.breadcrumbs)) event.breadcrumbs = event.breadcrumbs.map(scrubBreadcrumb).filter(Boolean)
  return event
}

// Breadcrumbs (the trail of actions before a crash) also leave the phone
export function scrubBreadcrumb(crumb) {
  if (!crumb) return crumb
  // Console lines can contain trip amounts, emails or server messages — drop them
  if (crumb.category === 'console') return null
  if (crumb.data) {
    const data = { ...crumb.data }
    for (const k of ['url', 'from', 'to']) if (data[k]) data[k] = stripUrl(data[k])
    return { ...crumb, data }
  }
  return crumb
}

export function initMonitoring() {
  if (!DSN) return
  Sentry.init({
    dsn: DSN,
    environment: import.meta.env.MODE,
    sendDefaultPii: false,       // no IP addresses or cookies
    tracesSampleRate: 0,         // errors only — keeps you inside the free plan
    beforeSend: scrubEvent,
    beforeBreadcrumb: scrubBreadcrumb,
    ignoreErrors: [
      'ResizeObserver loop',      // harmless browser noise
      'Network request failed',
      'Failed to fetch',
      'Load failed',
    ],
  })
}

// Tag errors with the signed-in driver's random id (never their email)
export function setMonitoringUser(id) {
  if (!DSN) return
  Sentry.setUser(id ? { id } : null)
}

// For errors we catch ourselves but still want to know about
export function reportError(error, context) {
  if (!DSN) { console.error(error); return }
  Sentry.captureException(error, context ? { extra: context } : undefined)
}

export const ErrorBoundary = Sentry.ErrorBoundary
