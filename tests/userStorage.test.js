import { describe, it, expect } from 'vitest'
import { store, setStorageUser } from '../src/lib/userStorage'

describe('each driver has a private drawer on the phone', () => {
  it('keeps two drivers on the same phone apart', () => {
    setStorageUser('alice'); store.setItem('copilot_city', 'Harrisburg')
    setStorageUser('bob')
    expect(store.getItem('copilot_city')).toBeNull()
    store.setItem('copilot_city', 'Pittsburgh')
    setStorageUser('alice')
    expect(store.getItem('copilot_city')).toBe('Harrisburg')
  })
  it('signed out = nothing can be read or written', () => {
    setStorageUser('alice'); store.setItem('copilot_plan', 'pro')
    setStorageUser(null)
    expect(store.getItem('copilot_plan')).toBeNull()
    store.setItem('copilot_plan', 'hacked')
    setStorageUser('alice')
    expect(store.getItem('copilot_plan')).toBe('pro')
  })
})
