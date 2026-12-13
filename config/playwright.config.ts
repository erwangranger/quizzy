// Playwright config for the pinned e2e smoke (issue #163).
//
// Launch contract (board card t_3194e120 / t_a045acb2): headless Chromium with
// CI-equivalent flags --no-sandbox --disable-dev-shm-usage. On the agent pod,
// set QUIZZY_CHROMIUM_PATH to the nosandbox wrapper
// (/opt/app-root/src/.hermes/tools/chromium-1254/chrome-linux64/chrome.real.nosandbox);
// in CI it stays unset and Playwright's own downloaded Chromium is used.
import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: '../e2e',
  timeout: 30_000,
  expect: { timeout: 5_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: process.env.CI ? 'line' : 'list',
  use: {
    // Fresh origin per CI run (vite preview of the exact dist this run built).
    // Override to run the same smoke against the deployed Pages origin.
    baseURL: process.env.QUIZZY_SMOKE_BASE_URL ?? 'http://127.0.0.1:4173',
    headless: true,
    viewport: { width: 1280, height: 800 },
    launchOptions: {
      executablePath: process.env.QUIZZY_CHROMIUM_PATH || undefined,
      args: ['--no-sandbox', '--disable-dev-shm-usage'],
    },
  },
})
