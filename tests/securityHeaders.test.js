/* global process */
// Guards the transport-security settings that keep every connection on HTTPS /
// TLS 1.3, where Vercel and Supabase negotiate hybrid post-quantum key exchange
// (X25519MLKEM768). The app itself does no public-key crypto.
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const root = process.cwd()
const vercel = JSON.parse(readFileSync(join(root, 'vercel.json'), 'utf8'))
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))

const globalHeaders = Object.fromEntries(
  vercel.headers
    .filter((h) => h.source === '/(.*)')
    .flatMap((h) => h.headers)
    .map(({ key, value }) => [key.toLowerCase(), value]),
)

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name)
    return statSync(p).isDirectory() ? walk(p) : [p]
  })
}

describe('transport security', () => {
  it('forces HTTPS with HSTS for at least a year, including subdomains', () => {
    const hsts = globalHeaders['strict-transport-security']
    expect(hsts).toBeTruthy()
    const maxAge = Number(/max-age=(\d+)/.exec(hsts)?.[1])
    expect(maxAge).toBeGreaterThanOrEqual(31536000)
    expect(hsts).toMatch(/includeSubDomains/)
  })

  it('upgrades any stray http:// request to https://', () => {
    const csp = globalHeaders['content-security-policy']
    expect(csp).toMatch(/upgrade-insecure-requests/)
    expect(csp).toMatch(/frame-ancestors 'none'/)
  })

  it('keeps the existing hardening headers', () => {
    expect(globalHeaders['x-content-type-options']).toBe('nosniff')
    expect(globalHeaders['x-frame-options']).toBe('DENY')
    expect(globalHeaders['referrer-policy']).toBeTruthy()
  })

  it('never calls a plain http:// endpoint from app code', () => {
    const offenders = walk(join(root, 'src'))
      .filter((f) => /\.(jsx?|tsx?)$/.test(f))
      .flatMap((f) =>
        [...readFileSync(f, 'utf8').matchAll(/['"`]http:\/\/([^'"`\s]+)/g)]
          .map((m) => m[1])
          .filter((host) => !/^(localhost|127\.0\.0\.1|www\.w3\.org)/.test(host))
          .map((host) => `${f}: http://${host}`),
      )
    expect(offenders).toEqual([])
  })

  it('requires a Node.js version that ships OpenSSL 3.5 (hybrid PQ TLS by default)', () => {
    const floor = /(\d+)\.(\d+)/.exec(pkg.engines?.node ?? '')
    expect(floor).toBeTruthy()
    const [major, minor] = [Number(floor[1]), Number(floor[2])]
    expect(major > 22 || (major === 22 && minor >= 20)).toBe(true)
  })
})
