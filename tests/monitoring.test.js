import { describe, it, expect } from 'vitest'
import { scrubEvent, scrubBreadcrumb } from '../src/lib/monitoring'

describe('crash reports never carry personal data', () => {
  it('drops login tokens from the page address (hash and query)', () => {
    const e = scrubEvent({ request: { url: 'https://app.example/reset?code=abc123#access_token=xyz', query_string: 'code=abc123', headers: { a: 1 }, cookies: 'c' } })
    expect(e.request).toEqual({ url: 'https://app.example/reset' })
  })
  it('keeps only the random user id', () => {
    expect(scrubEvent({ user: { id: 'u1', email: 'a@b.c', ip_address: '1.2.3.4' } }).user).toEqual({ id: 'u1' })
  })
  it('scrubs breadcrumbs: no console lines, no tokens in navigation/fetch urls', () => {
    expect(scrubBreadcrumb({ category: 'console', message: 'Trip $42 for a@b.c' })).toBeNull()
    expect(scrubBreadcrumb({ category: 'navigation', data: { from: '/#access_token=x', to: '/home?code=y' } }).data)
      .toEqual({ from: '/', to: '/home' })
    const e = scrubEvent({ breadcrumbs: [{ category: 'console', message: 'x' }, { category: 'fetch', data: { url: 'https://api/x?apikey=k' } }] })
    expect(e.breadcrumbs).toEqual([{ category: 'fetch', data: { url: 'https://api/x' } }])
  })
})
