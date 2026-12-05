import { beforeEach } from 'vitest'
import { setStorageUser } from '../src/lib/userStorage'

// Every test starts with an empty phone and driver "u1" signed in
beforeEach(() => {
  localStorage.clear()
  setStorageUser('u1')
})
