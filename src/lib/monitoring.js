// ============================================================
// Monitoring — the crash alarm (Sentry)
// Sends an alert when the app breaks on someone's phone.
// Only runs when VITE_SENTRY_DSN is set in Vercel.
// Privacy: no emails, names, trip data or AI chats are sent —
// just the error, the screen, the browser, and a random user id.
// ============================================================

import * as Sentry from '@sentry/react'

const DSN = import.meta.env.VITE_SENTRY_DSN

export function initMonitoring() {
  if (!DSN) return
  Sentry.init({
    dsn: DSN,
    environment: import.meta.env.MODE,
    sendDefaultPii: false,       // no IP addresses or cookies
    tracesSampleRate: 0,         // errors only — keeps you inside the free plan
    beforeSend(event) {
      // Strip anything that could carry personal data
      if (event.user) event.user = { id: event.user.id }
      if (event.request) { delete event.request.cookies; delete event.request.headers }
      if (event.request?.url) event.request.url = event.request.url.split('#')[0] // drop login tokens in the URL hash
      return event
    },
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
