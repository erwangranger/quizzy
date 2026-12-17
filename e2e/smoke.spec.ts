// Pinned headless-Chromium e2e smoke (issue #163).
//
// The browser-level regression net the unit suite cannot see: served origin,
// service worker, real browser (board card t_3194e120). Runs against a served
// production build (`npm run preview`, wired as the `smoke` job in
// .github/workflows/deploy.yml) or any origin via QUIZZY_SMOKE_BASE_URL.
//
// Assertions are pinned against the UI as of main @ 9804442 and deliberately
// exact (counts, first/last bank) so UI drift fails here instead of silently
// passing, the same policy as questionBank.test.ts's shipped-total pins.
// Update the pins in the same PR that changes the UI.
import { expect, test, type Locator, type Page } from '@playwright/test'

// shippedBanks.ts customQuizzes length (Canada sample first, Pour les neveux
// last). Issue #86 measured 8; Costa Rica landed since (9 as of #163), and
// Pour les neveux makes 10.
const SHIPPED_BANK_COUNT = 10
const MIN_TAP_TARGET_PX = 44

test.beforeEach(async ({ page }) => {
  // Checklist section 0.4: a persisted save hijacks the start flow and the
  // language persists; clear before every navigation (runs before the app's
  // own scripts on each document).
  // The analytics consent banner (opt-in, decision 2026-12-14) sits over the
  // bottom of the viewport on a first visit. These smoke tests cover game UI,
  // so they record a Decline up front; e2e/consent.spec.ts covers the banner.
  await page.addInitScript(() => {
    window.localStorage.clear()
    window.localStorage.setItem('quizzy.analytics-consent', 'denied')
  })
})

// Checklist section 0.3: bust service workers and every cache key on arrival.
// A fresh browser context has no registrations, so this is a no-op on the CI
// lane's fresh preview origin, but it keeps the smoke honest when pointed at
// a reused origin (QUIZZY_SMOKE_BASE_URL) where the PWA re-armed after a
// rebuild and would otherwise mask the new bundle.
async function bustServiceWorker(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const regs = (await navigator.serviceWorker?.getRegistrations()) ?? []
    await Promise.all(regs.map((r) => r.unregister()))
    const keys = (await caches?.keys()) ?? []
    await Promise.all(keys.map((k) => caches.delete(k)))
  })
}

// Checklist A.7: error hooks; both arrays must be empty at the checkpoint.
// Console noise from failed third-party resource loads (fonts on a
// locked-down runner) is not an app regression; real JS errors surface as
// pageerror and are always fatal.
function trackErrors(page: Page): { fatal: () => void } {
  const pageErrors: string[] = []
  const consoleErrors: string[] = []
  page.on('pageerror', (e) => pageErrors.push(String(e)))
  page.on('console', (m) => {
    if (m.type() === 'error' && !/net::|Failed to load resource/i.test(m.text())) {
      consoleErrors.push(m.text())
    }
  })
  return {
    fatal: () => {
      expect(pageErrors, 'uncaught page errors').toEqual([])
      expect(consoleErrors, 'console errors').toEqual([])
    },
  }
}

async function openStarter(page: Page): Promise<void> {
  await page.goto('/')
  await bustServiceWorker(page)
  await expect(page.locator('button.start')).toBeVisible()
}

// One played round on Canada sample: every one of its 10 questions carries a
// source_url, so the reveal deterministically shows the Source link.
async function loadSampleBank(page: Page): Promise<void> {
  await openStarter(page)
  await page.locator('button.custom-fold').click()
  await page.locator('#custom-deck-panel .chips.shipped-banks button', { hasText: 'Canada sample' }).click()
  await expect(page.locator('p.custom-status')).toContainText(/Loaded 10 questions/)
  await page.locator('button.start').click()
  const question = page.locator('h2').first()
  await expect(question).toBeVisible()
  await expect(question).not.toBeEmpty()
}

async function answerRound(page: Page): Promise<void> {
  await page
    .locator('ul li button')
    .filter({ has: page.locator('.choice-text') })
    .first()
    .click()
  await expect(page.locator('.reveal')).toBeVisible()
}

async function playSampleRound(page: Page): Promise<void> {
  await loadSampleBank(page)
  await answerRound(page)
}

// (a) About click-through + the shipped-banks list.
test('About click-through and the shipped-banks list', async ({ page }) => {
  const errors = trackErrors(page)
  await openStarter(page)

  const fold = page.locator('button.custom-fold')
  await expect(fold).toHaveAttribute('aria-expanded', 'false')
  await fold.click()
  await expect(fold).toHaveAttribute('aria-expanded', 'true')
  const chips = page.locator('#custom-deck-panel .chips.shipped-banks button')
  await expect(chips).toHaveCount(SHIPPED_BANK_COUNT)
  await expect(chips.first()).toContainText('Canada sample')
  await expect(chips.last()).toContainText('Pour les neveux')

  const about = page.locator('button.about-button')
  await expect(about).toHaveAttribute('aria-expanded', 'false')
  await about.click()
  await expect(about).toHaveAttribute('aria-expanded', 'true')
  const panel = page.locator('#about-panel')
  await expect(panel).toBeVisible()
  await expect(panel.locator('p.version')).toContainText(/^v\d+\.\d+/)

  errors.fatal()
})

// (b) One played round: a question renders, an answer is selected, the reveal
// is triggered, and the Source link appears with a well-formed href.
test('One played round reaches the reveal with a well-formed Source link', async ({ page }) => {
  const errors = trackErrors(page)
  await playSampleRound(page)

  const source = page.locator('a.source-link')
  await expect(source).toBeVisible()
  const href = await source.getAttribute('href')
  expect(href, 'source link href').toMatch(/^https?:\/\//)
  await expect(page.locator('button.primary', { hasText: 'Next' })).toBeVisible()

  errors.fatal()
})

// (c) In-place ?bank= load: the bank loads into the SAME document (no
// navigation, no redirect) and the custom bank chip is selected.
//
// Note on the URL search string: the decomposition cards (via issue #86)
// specced "URL search stays empty after load". The app has never stripped
// the param — git log --all -S replaceState is empty, including at the
// 349668c commit #86 measured; its "search stayed ''" line was observed on
// the launcher-chip path, which never touches the URL. The in-place contract
// that IS real (and regression-prone) is same-document load, asserted here
// with a per-document marker: addInitScript re-runs on every new document,
// so a redirect or reload would change the marker.
test('?bank= loads in place: no navigation, custom chip selected', async ({ page }) => {
  const errors = trackErrors(page)
  await page.addInitScript(() => {
    ;(window as unknown as Record<string, unknown>).__smokeDocId = Math.random().toString(36).slice(2)
  })
  await page.goto('/?bank=demo-bank.json')
  await bustServiceWorker(page)

  const docId = await page.evaluate(() => (window as unknown as Record<string, unknown>).__smokeDocId)

  const chip = page.locator('.chips[role="group"] button', { hasText: 'Custom: demo-bank' })
  await expect(chip).toBeVisible()
  await expect(chip).toHaveAttribute('aria-pressed', 'true')

  // The loaded bank is actually playable, not just selected.
  await page.locator('button.start').click()
  await expect(page.locator('h2').first()).toBeVisible()

  // Still the same document the bank loaded into: no redirect, no reload.
  const docIdAfter = await page.evaluate(() => (window as unknown as Record<string, unknown>).__smokeDocId)
  expect(docIdAfter, 'same document across the ?bank= load').toBe(docId)

  errors.fatal()
})

// (c2) One pre-filled link: ?lang=fr sets the French interface, ?players=2 the
// roster (pass-and-play by default), ?bank= preselects the Pour les neveux
// deck. Starts in the same document, no redirect.
test('pre-filled link: French, 2 players, Pour les neveux preselected', async ({ page }) => {
  const errors = trackErrors(page)
  await page.goto('/?bank=pour-les-neveux.json&lang=fr&players=2')
  await bustServiceWorker(page)

  await expect(page.locator('html')).toHaveAttribute('lang', 'fr')
  // French UI: the category reads "Personnalisé: pour-les-neveux" (locales.test.ts).
  const chip = page.locator('.chips[role="group"] button', { hasText: 'pour-les-neveux' })
  await expect(chip).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.seg-players button[aria-pressed="true"]')).toHaveText('2')

  await page.locator('button.start').click()
  await expect(page.locator('h2').first()).toBeVisible()
  await expect(page.locator('h2').first()).not.toBeEmpty()

  errors.fatal()
})

// (d) Sub-44px tap-target probe — ON by default since the 390x844 passes
// (PR #121 #86-fix landing, then an independent QA pass on a97e8cbf at
// 390x844 DPR 3): the #86-finding-1 element set measures PASS at 1280x800
// and at 390x844. Opt a lane out with QUIZZY_SMOKE_TAP_TARGET=0.
test('Sub-44px tap-target probe (opt out: QUIZZY_SMOKE_TAP_TARGET=0)', async ({ page }) => {
  test.skip(process.env.QUIZZY_SMOKE_TAP_TARGET === '0', 'tap-target probe disabled via QUIZZY_SMOKE_TAP_TARGET=0')
  // Skip lives on the QUESTION screen only (v-if="!store.revealed"): measure
  // it before answering. Issue #86 measured it there too.
  await loadSampleBank(page)
  const skip = page.locator('.foot-actions button.text-btn', { hasText: 'Skip' })
  const skipBox = await skip.boundingBox()
  expect(skipBox, 'Skip is rendered on the question screen').not.toBeNull()
  expect(skipBox!.height, `Skip tap-target height (iOS HIG minimum ${MIN_TAP_TARGET_PX}px)`).toBeGreaterThanOrEqual(
    MIN_TAP_TARGET_PX,
  )

  await answerRound(page)
  const targets: Array<[string, Locator]> = [
    ['reveal Source link', page.locator('a.source-link')],
    ['Flag this question', page.locator('button.flag-btn')],
    ['Next', page.locator('button.primary', { hasText: 'Next' })],
  ]
  for (const [label, locator] of targets) {
    const box = await locator.boundingBox()
    expect(box, `${label} is rendered`).not.toBeNull()
    expect(box!.height, `${label} tap-target height (iOS HIG minimum ${MIN_TAP_TARGET_PX}px)`).toBeGreaterThanOrEqual(
      MIN_TAP_TARGET_PX,
    )
  }

  // About text-link rows (the PR #92 tap-target pass made these 44px strips).
  await page.locator('button.about-button').click()
  await expect(page.locator('#about-panel')).toBeVisible()
  for (const row of await page.locator('#about-panel .links a').all()) {
    const box = await row.boundingBox()
    expect(box, 'About link row is rendered').not.toBeNull()
    expect(box!.height, 'About link row height').toBeGreaterThanOrEqual(MIN_TAP_TARGET_PX)
  }
})
