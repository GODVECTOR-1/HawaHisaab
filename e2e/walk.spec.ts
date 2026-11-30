import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

// The whole product once, as a new person: Welcome → onboarding (location granted, example family, default home) →
// Today → Family → Budget (apply metro) → Home → Ask → Settings → Delete my data. Axe runs on every page: zero
// serious or critical violations.

async function axe(page: Page, name: string) {
  // Let one-shot entrance animations finish (a fading card would be measured at partial opacity); loops never end.
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .every(a => a.effect?.getComputedTiming().iterations === Infinity || a.playState !== 'running'),
  )
  await expect.soft(page.locator('h1'), `${name}: one h1`).toHaveCount(1)
  await expect.soft(page.locator('main#main'), `${name}: main landmark`).toHaveCount(1)
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze()
  const bad = violations.filter(v => v.impact === 'moderate' || v.impact === 'serious' || v.impact === 'critical')
  expect
    .soft(bad.map(v => `${name}: ${v.id} (${v.impact}) ${v.nodes.length}× ${v.nodes[0]?.target.join(' ')}`))
    .toEqual([])
}

test('a new family, from Welcome to Delete my data', async ({ page }) => {
  // Every page of the walk runs clean: no uncaught error, and no error the app logs itself (a shader that fails to
  // compile or link logs one: lib/gl). The browser's own network-failure lines are not the app's.
  const errors: string[] = []
  page.on('pageerror', err => errors.push(`pageerror: ${err.message}`))
  page.on('console', msg => {
    if (msg.type() === 'error' && !msg.text().startsWith('Failed to load resource')) errors.push(msg.text())
  })
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await axe(page, 'welcome')
  await page.getByRole('link', { name: /Get started/ }).click()

  // Onboarding: location (granted by the browser context), example family, default home.
  await page.getByRole('button', { name: 'Use my location' }).click()
  await expect(page.getByText(/Chosen place/)).toBeVisible()
  await axe(page, 'onboarding: location')
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Use an example family' }).click()
  await expect(page.getByText('Dadi', { exact: true })).toBeVisible()
  await axe(page, 'onboarding: family')
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Use a default home' }).click()
  await axe(page, 'onboarding: home')
  await page.getByRole('button', { name: 'Finish' }).click()

  // Today: the hero first, then the plan (rules: the Gemini stub answers no structured task).
  await page.waitForURL('**/today')
  await expect(page.getByText(/24-hour AQI/)).toBeVisible()
  await expect(page.getByText('Quick plan (no AI)')).toBeVisible({ timeout: 30_000 })
  await expect(page.getByRole('link', { name: /Riya/ }).first()).toBeVisible()
  await axe(page, 'today')

  await page.goto('/family')
  await expect(page.getByRole('tab', { name: /Aarav/ })).toBeVisible({ timeout: 30_000 })
  await axe(page, 'family')

  // Budget: a cleaner commute, applied to Riya's routine.
  await page.getByRole('link', { name: 'Riya’s air budget' }).first().click()
  const live = page.getByText(/^Today’s estimate:/)
  const before = await live.textContent()
  await page.getByText('Metro', { exact: true }).click()
  await expect(live).not.toHaveText(before ?? '')
  await page.getByRole('button', { name: 'Apply to my routine' }).click()
  await expect(page.getByRole('button', { name: 'Saved' })).toBeVisible()
  await axe(page, 'budget')

  await page.goto('/home')
  await expect(page.getByRole('heading', { level: 2, name: 'Bedroom' })).toBeVisible({ timeout: 30_000 })
  await axe(page, 'home')

  // Ask: one question, answered after a tool call, with its source.
  await page.goto('/ask')
  await page.getByLabel('Your question').fill('Is the air OK for Aarav to play outside now?')
  await page.getByRole('button', { name: 'Send question' }).click()
  await expect(page.getByText(/E2E stub: the air near you/)).toBeVisible({ timeout: 30_000 })
  await expect(
    page
      .getByRole('log')
      .getByRole('button', { name: /CPCB|Model estimate/ })
      .first(),
  ).toBeVisible()
  await axe(page, 'ask')

  // Settings → Delete my data → back on Welcome.
  await page.goto('/settings')
  await expect(page.getByRole('button', { name: 'Delete my data' })).toBeEnabled() // loaded, not mid-fade from disabled
  await axe(page, 'settings')
  await page.getByRole('button', { name: 'Delete my data' }).click()
  await page.getByRole('button', { name: 'Delete data' }).click()
  await page.waitForURL('**/?toast=data-deleted')
  await expect(page.getByText('Your data was deleted.')).toBeVisible()
  await page.goto('/today')
  await page.waitForURL(url => url.pathname === '/')
  expect(errors).toEqual([])
})
