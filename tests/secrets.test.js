import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

// Anything in src/ ends up in every visitor's browser. Secrets must never be there.
function files(dir) {
  return readdirSync(dir).flatMap(f => {
    const p = join(dir, f)
    return statSync(p).isDirectory() ? files(p) : /\.(js|jsx|ts|tsx|json|html|css)$/.test(f) ? [p] : []
  })
}
const DANGER = [
  [/sk-ant-[a-z0-9]/i, 'an Anthropic API key'],
  [/AIza[0-9A-Za-z_-]{30,}/, 'a Google API key'],
  [/sk_live_[0-9a-zA-Z]{10,}/, 'a live payment secret key'],
  [/re_[A-Za-z0-9]{20,}/, 'a Resend API key'],
  [/service_role/i, 'the Supabase service-role key'],
  [/VITE_[A-Z_]*(SECRET|SERVICE|ANTHROPIC|GEMINI|RESEND)/, 'a secret exposed as a VITE_ variable'],
]

describe('no secret keys in the app code', () => {
  for (const file of [...files('src'), 'index.html']) {
    it(file, () => {
      const text = readFileSync(file, 'utf8')
      for (const [re, what] of DANGER) {
        expect(re.test(text), `${file} looks like it contains ${what}`).toBe(false)
      }
    })
  }
})
