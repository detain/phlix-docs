import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue-jsx'

export default defineConfig({
  plugins: [vue()],
  test: {
    globals: true,
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      reportsDirectory: 'coverage',
      // The anchor gate runs as a spawned child process in tests; without this
      // its in-process coverage would read 0% despite the fixture suite.
      autoAttachSubprocess: true,
      include: [
        'docs/.vitepress/**/*.ts',
        '!docs/.vitepress/dist/**',
        'scripts/check-anchor-links.mjs'
      ],
      // Floors measured 2026-12-01 from `npm run test:coverage` (87 tests):
      // statements 85.5% (118/138), branches 61.76% (42/68),
      // functions 63.63% (7/11), lines 88.69% (102/115). Values below pin the
      // observed floor (rounded down); raising them requires a re-measure.
      thresholds: {
        statements: 85,
        branches: 60,
        functions: 63,
        lines: 88
      }
    }
  }
})
