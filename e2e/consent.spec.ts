// Opt-in analytics consent (decision 2026-12-14, option B, EU/Quebec) against
// the served production build. A fresh browser context has no stored choice,
// so the banner shows on first visit. Checks the network, not just the UI:
// gtag must not load before Accept, and a Decline must keep it off for good.
import { expect, test, type Page } from '@playwright/test'

const CONSENT_KEY = 'quizzy.analytics-consent'
const BANNER = '[role="region"][aria-label="Analytics consent"]'

// No localStorage reset here: Playwright gives every test a fresh context, and
// an init-script clear would also wipe the stored choice on reload.

function trackGoogleRequests(page: Page): string[] {
  const hits: string[] = []
  page.on('request', (r) => {
    if (/googletagmanager|google-analytics\.com/.test(r.url())) hits.push(r.url())
  })
  return hits
}

test('first visit shows the banner and loads no Google script', async ({ page }) => {
  const hits = trackGoogleRequests(page)
  await page.goto('/')
  await expect(page.locator(BANNER)).toBeVisible()
  await expect(page.locator(BANNER).getByRole('button', { name: 'Accept' })).toBeVisible()
  await expect(page.locator(BANNER).getByRole('button', { name: 'Decline' })).toBeVisible()
  // No choice yet: starting a game must not load GA.
  await page.locator('button.start').click()
  await page.waitForTimeout(1500)
  expect(hits).toEqual([])
})

test('Decline keeps analytics off across a game start and a reload', async ({ page }) => {
  const hits = trackGoogleRequests(page)
  await page.goto('/')
  await page.locator(BANNER).getByRole('button', { name: 'Decline' }).click()
  await expect(page.locator(BANNER)).toHaveCount(0)
  expect(await page.evaluate((k) => window.localStorage.getItem(k), CONSENT_KEY)).toBe('denied')

  await page.locator('button.start').click()
  await page.reload()
  await expect(page.locator(BANNER)).toHaveCount(0)
  await page.waitForTimeout(1500)
  expect(hits).toEqual([])
})

test('Accept loads gtag and records the choice', async ({ page }) => {
  const hits = trackGoogleRequests(page)
  await page.goto('/')
  await page.locator(BANNER).getByRole('button', { name: 'Accept' }).click()
  await expect(page.locator(BANNER)).toHaveCount(0)
  expect(await page.evaluate((k) => window.localStorage.getItem(k), CONSENT_KEY)).toBe('granted')

  await page.locator('button.start').click()
  await expect.poll(() => hits.some((u) => u.includes('/gtag/js'))).toBe(true)
})
