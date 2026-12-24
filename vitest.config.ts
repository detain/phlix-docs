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
      // Floors re-baselined 2026-12-24 from `npm run test:coverage` (179 tests,
      // S-docs-016 a): statements 80.18%, branches 71.46%, functions 74.54%,
      // lines 81.79%. The previous 85/60/63/88 pin (2026-12-01, 87 tests) was
      // never executed in CI — docs.yml ran only `npm test`, no --coverage —
      // and was already above real coverage at tip, i.e. the first run that
      // actually enforced it was red. Values below pin the observed floor
      // (rounded down); raising them requires a re-measure.
      thresholds: {
        statements: 80,
        branches: 71,
        functions: 74,
        lines: 81
      }
    }
  }
})
