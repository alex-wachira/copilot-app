import { defineConfig } from 'vitest/config'

// Robot checkers: run with `npm test`
export default defineConfig({
  test: {
    environment: 'jsdom',
    include: ['tests/**/*.test.js'],
    setupFiles: ['tests/setup.js'],
    restoreMocks: true,
  },
})
