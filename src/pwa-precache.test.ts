// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { pwaOptions } from '../config/vite.config'

const repoRoot = fileURLToPath(new URL('..', import.meta.url))
const FIVE_MIB = 5 * 1024 * 1024

// Regression guard for issue #50. Workbox's default maximumFileSizeToCacheInBytes
// (2 MiB) silently drops files from the precache manifest once they grow past it —
// a build-time warning only, so CI stays green while the offline shell breaks.
// These tests pin the ceiling explicitly and prove the real CLI build still lists
// the main entry chunk in the generated service worker.
describe('PWA precache invariant', () => {
  it('sets an explicit precache size ceiling instead of the 2 MiB workbox default', () => {
    expect(
      pwaOptions.workbox?.maximumFileSizeToCacheInBytes,
      'maximumFileSizeToCacheInBytes must be set explicitly so the ceiling can never silently revert to the 2 MiB default'
    ).toBe(FIVE_MIB)
  })

  it('keeps separate maskable and any icons in the manifest', () => {
    const manifest = pwaOptions.manifest || undefined
    const icons = manifest?.icons ?? []
    const anyIcons = icons.filter((i) => String(i.purpose).split(' ').includes('any'))
    const maskableIcons = icons.filter((i) => String(i.purpose).split(' ').includes('maskable'))
    expect(anyIcons.length, 'need icons with purpose "any"').toBeGreaterThan(0)
    expect(maskableIcons.length, 'need dedicated icons with purpose "maskable"').toBeGreaterThan(0)
    // one artwork cannot serve both purposes: no icon may declare both at once
    for (const icon of icons) {
      expect(String(icon.purpose), `${icon.src} must not combine purposes`).not.toContain(' ')
    }
    // the maskable files must actually ship in public/
    for (const icon of maskableIcons) {
      expect(() => statSync(resolve(repoRoot, 'public', icon.src)), `missing ${icon.src}`).not.toThrow()
    }
  })

  it('keeps the main entry chunk in the built precache manifest', { timeout: 400_000 }, () => {
    const outDir = mkdtempSync(resolve(tmpdir(), 'quizzy-precache-'))
    try {
      // Real production CLI build (child process: vitest aliases its own vite
      // copy, so building in-process would not exercise the project's vite).
      // NODE_ENV must be pinned: inherited NODE_ENV=test makes vite-plugin-pwa
      // emit a sw.js with an EMPTY precache manifest (verified: NODE_ENV=test
      // build => 0 entries), so this test always builds as production.
      execFileSync(
        process.execPath,
        [
          resolve(repoRoot, 'node_modules/vite/bin/vite.js'),
          'build',
          '--config', resolve(repoRoot, 'config/vite.config.ts'),
          '--outDir', outDir,
          '--emptyOutDir',
          '--logLevel', 'error',
        ],
        { cwd: repoRoot, stdio: 'pipe', timeout: 300_000, env: { ...process.env, NODE_ENV: 'production' } },
      )

      const sw = readFileSync(resolve(outDir, 'sw.js'), 'utf8')
      const urls = [...sw.matchAll(/url:\s*["']([^"']+)["']/g)].map((m) => m[1])
      expect(urls.length, `precache manifest should not be empty: got ${JSON.stringify(urls)}`).toBeGreaterThan(0)

      // Main entry chunk = largest JS asset emitted into assets/
      const assetsDir = resolve(outDir, 'assets')
      const jsAssets = readdirSync(assetsDir)
        .filter((f) => f.endsWith('.js'))
        .map((f) => ({ file: f, bytes: statSync(resolve(assetsDir, f)).size }))
        .sort((a, b) => b.bytes - a.bytes)
      expect(jsAssets.length, 'build should emit JS assets').toBeGreaterThan(0)
      const main = jsAssets[0]

      expect(
        urls,
        `main chunk assets/${main.file} (${(main.bytes / 1024).toFixed(0)} KB) was dropped from the precache manifest — the offline shell would break. Check maximumFileSizeToCacheInBytes in config/vite.config.ts.`
      ).toContain(`assets/${main.file}`)

      // The offline shell itself must be precached too
      expect(urls).toContain('index.html')
    } finally {
      rmSync(outDir, { recursive: true, force: true })
    }
  })
})
