import { defineConfig, devices } from '@playwright/test'

// E2E (PLAN AG-14, FINAL_PROMPTS F2): the whole walk on a production build with E2E_STUBS=1 (recorded fixtures for
// CPCB, Open-Meteo and Gemini; Supabase stays real), at 320 px, 768 px, in the dark theme and once with reduced motion.
// Run: npm run e2e (builds first). Needs NEXT_PUBLIC_SUPABASE_URL / _ANON_KEY with anonymous sign-ins enabled.

const PORT = 3200

export default defineConfig({
  testDir: 'e2e',
  timeout: 120_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    geolocation: { latitude: 28.65195, longitude: 77.23149 },
    permissions: ['geolocation'],
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'phone-320', use: { ...devices['Desktop Chrome'], viewport: { width: 320, height: 720 } } },
    { name: 'tablet-768', use: { ...devices['Desktop Chrome'], viewport: { width: 768, height: 1024 } } },
    {
      name: 'dark-390',
      use: { ...devices['Desktop Chrome'], viewport: { width: 390, height: 844 }, colorScheme: 'dark' },
    },
    {
      name: 'reduced-motion',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1280, height: 800 },
        contextOptions: { reducedMotion: 'reduce' },
      },
    },
  ],
  webServer: {
    command: `npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}/api/health`,
    env: { E2E_STUBS: '1' },
    reuseExistingServer: false,
    timeout: 120_000,
  },
})
