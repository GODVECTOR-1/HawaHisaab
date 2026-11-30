// npm run lighthouse: Lighthouse (mobile defaults: Moto G emulation, simulated slow 4G) on /, /onboarding and /today
// with a saved example household, against a production build with E2E_STUBS=1 (fixtures, so the numbers repeat).
// Start the server first: `npx next build && E2E_STUBS=1 npx next start -p 3200`. The household is deleted at the end.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from '@playwright/test'

const BASE = process.env.LH_BASE ?? 'http://localhost:3200'
const PORT = 9333
const PAGES = (process.env.LH_PAGES ?? '/,/onboarding,/today').split(',')

type Lhr = NonNullable<Awaited<ReturnType<(typeof import('lighthouse'))['default']>>>['lhr']

/** One page: its four scores and vitals, every failing a11y / best-practice / SEO audit, and perf opportunities. */
function report(path: string, lhr: Lhr) {
  const score = (id: string) => String(Math.round((lhr.categories[id]?.score ?? 0) * 100)).padStart(4)
  const audit = (id: string) => lhr.audits[id]?.displayValue ?? '-'
  console.log(
    `${path.padEnd(13)}${score('performance')}  ${score('accessibility')}  ${score('best-practices')}  ${score('seo')}   ${audit('largest-contentful-paint').padEnd(7)} ${audit('total-blocking-time').padEnd(6)} ${audit('cumulative-layout-shift')}`,
  )
  for (const id of ['accessibility', 'best-practices', 'seo']) {
    for (const ref of lhr.categories[id]?.auditRefs ?? []) {
      const a = lhr.audits[ref.id]
      if (ref.weight > 0 && a && a.score !== null && a.score < 1) console.log(`    ${id}: ${a.id} — ${a.title}`)
    }
  }
  if (process.env.LH_DEBUG)
    for (const id of ['long-tasks', 'mainthread-work-breakdown', 'bootup-time', 'layout-shifts'])
      console.log(
        '    DEBUG',
        id,
        JSON.stringify(((lhr.audits[id]?.details as { items?: unknown[] } | undefined)?.items ?? []).slice(0, 6)).slice(
          0,
          900,
        ),
      )
  const perf = lhr.categories.performance?.score ?? 1
  if (perf < 0.9) {
    const opportunities = Object.values(lhr.audits).filter(
      a => a.details?.type === 'opportunity' && (a.numericValue ?? 0) > 100,
    )
    for (const a of opportunities) console.log(`    perf: ${a.id} — ${a.displayValue ?? ''}`)
  }
}

async function main(): Promise<void> {
  const { default: lighthouse } = await import('lighthouse')
  const profile = mkdtempSync(join(tmpdir(), 'hh-lh-'))
  // One persistent profile: Lighthouse's tabs share the signed-in session the onboarding below creates.
  const context = await chromium.launchPersistentContext(profile, {
    args: [`--remote-debugging-port=${PORT}`],
    geolocation: { latitude: 28.65195, longitude: 77.23149 },
    permissions: ['geolocation'],
  })
  const page = context.pages()[0] ?? (await context.newPage())
  try {
    await page.goto(`${BASE}/onboarding`)
    await page.getByRole('button', { name: 'Use my location' }).click()
    await page.getByText(/Chosen place/).waitFor()
    await page.getByRole('button', { name: 'Next' }).click()
    await page.getByRole('button', { name: 'Use an example family' }).click()
    await page.getByRole('button', { name: 'Next' }).click()
    await page.getByRole('button', { name: 'Finish' }).click()
    await page.waitForURL('**/today')
    await page.getByText('Quick plan (no AI)').waitFor({ timeout: 60_000 })

    console.log('page          perf  a11y  best  seo   LCP     TBT    CLS')
    for (const path of PAGES) {
      const result = await lighthouse(`${BASE}${path}`, {
        port: PORT,
        output: 'json',
        logLevel: 'error',
        onlyCategories: ['performance', 'accessibility', 'best-practices', 'seo'],
      })
      const lhr = result?.lhr
      if (!lhr) throw new Error(`no result for ${path}`)
      report(path, lhr)
    }
  } finally {
    await page.goto(`${BASE}/settings`)
    await page.getByRole('button', { name: 'Delete my data' }).click()
    await page.getByRole('button', { name: 'Delete data' }).click()
    await page.waitForURL('**/?toast=data-deleted').catch(() => console.error('could not delete the test household'))
    await context.close()
    try {
      rmSync(profile, { recursive: true, force: true })
    } catch {
      // Chrome may still hold the profile on Windows; it is in the temp folder.
    }
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err)
  process.exitCode = 1
})
