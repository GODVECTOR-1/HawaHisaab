import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('.', import.meta.url)) } },
  test: {
    include: ['test/**/*.test.{ts,tsx}'],
    setupFiles: ['test/setup.ts'],
    coverage: {
      provider: 'v8',
      // All logic in lib/ and the app helpers. Left out: browser/Supabase wiring the E2E walk covers
      // (the data provider, Supabase clients, the recorded E2E stubs).
      include: ['lib/**/*.{ts,tsx}', 'app/**/_lib/*.ts'],
      exclude: ['lib/app-data.tsx', 'lib/supabase/**', 'lib/server/supabase.ts', 'lib/server/e2e-stubs.ts'],
      thresholds: { lines: 95, 'lib/core/**': { lines: 100 } },
    },
  },
})
