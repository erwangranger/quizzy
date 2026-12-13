// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative, resolve, sep } from 'node:path'
import { pwaOptions } from '../config/vite.config'

const repoRoot = fileURLToPath(new URL('..', import.meta.url))
const FIVE_MIB = 5 * 1024 * 1024

// Translate the glob subset the config uses ('**/', '*', '{a,b,c}') into a
// RegExp. Only an explicit character allowlist is accepted: an unmodelable
// pattern must fail loudly here, never silently match nothing.
function globToRegExp(pattern: string): RegExp {
  if (!/^[A-Za-z0-9_\-./{}*,]+$/.test(pattern)) {
    throw new Error(`unsupported glob pattern (only '**/', '*' and '{a,b}' are modelled): ${pattern}`)
  }
  let out = ''
  let i = 0
  while (i < pattern.length) {
    if (pattern.startsWith('**/', i)) {
      out += '(?:.*/)?'
      i += 3
    } else if (pattern[i] === '*') {
      out += '[^/]*'
      i += 1
    } else if (pattern[i] === '{') {
      const end = pattern.indexOf('}', i)
      const alts =
        end === -1
          ? []
          : pattern
              .slice(i + 1, end)
              .split(',')
              .map((a) => {
                if (!/^[A-Za-z0-9_.]+$/.test(a)) throw new Error(`unsupported brace alternative in glob: ${pattern}`)
                return a.replaceAll('.', '\\.')
              })
      if (alts.length === 0) throw new Error(`unsupported brace pattern: ${pattern}`)
      out += `(?:${alts.join('|')})`
      i = end + 1
    } else {
      out += pattern[i] === '.' ? '\\.' : pattern[i]
      i += 1
    }
  }
  return new RegExp(`^${out}$`)
}

// Regression guard for issue #50. Workbox's default maximumFileSizeToCacheInBytes
// (2 MiB) silently drops files from the precache manifest once they grow past it —
// a build-time warning only, so CI stays green while the offline shell breaks.
// These tests pin the ceiling explicitly and prove the real CLI build respects it:
// the main entry chunk and every other precache-eligible file (bank JSONs, css,
// fonts) must land in the generated service worker, with nothing silently skipped.
describe('PWA precache invariant', () => {
  it('sets an explicit precache size ceiling instead of the 2 MiB workbox default', () => {
    expect(
      pwaOptions.workbox?.maximumFileSizeToCacheInBytes,
      'maximumFileSizeToCacheInBytes must be set explicitly so the ceiling can never silently revert to the 2 MiB default',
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

  it('keeps every precache-eligible built asset in the manifest and under the cap', { timeout: 400_000 }, () => {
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
          '--config',
          resolve(repoRoot, 'config/vite.config.ts'),
          '--outDir',
          outDir,
          '--emptyOutDir',
          '--logLevel',
          'error',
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
        `main chunk assets/${main.file} (${(main.bytes / 1024).toFixed(0)} KB) was dropped from the precache manifest — the offline shell would break. Check maximumFileSizeToCacheInBytes in config/vite.config.ts.`,
      ).toContain(`assets/${main.file}`)

      // The offline shell itself must be precached too
      expect(urls).toContain('index.html')

      // The largest-JS check above covers the main chunk only. Any OTHER
      // precache-eligible asset that grows past maximumFileSizeToCacheInBytes
      // (the bank JSONs under public/, a future font or css bundle) is still
      // dropped from the manifest with a build-time warning only, so CI stays
      // green while offline play quietly loses the file. Workbox keeps exactly
      // the entries with size <= maximumFileSizeToCacheInBytes (verified against
      // workbox-build's maximumSizeTransform), so sweep the whole build output:
      // every file the configured globPatterns match, minus workbox's own two
      // artifacts, must be under the cap AND present in the generated manifest.
      const cap = pwaOptions.workbox?.maximumFileSizeToCacheInBytes ?? Number.NaN
      const patterns = pwaOptions.workbox?.globPatterns ?? []
      expect(patterns.length, 'globPatterns must stay configured for the built-output sweep').toBeGreaterThan(0)
      const matchers = patterns.map((p) => globToRegExp(p))
      const allFiles = readdirSync(outDir, { recursive: true, withFileTypes: true })
        .filter((e) => e.isFile())
        .map((e) => relative(outDir, join(e.parentPath, e.name)).split(sep).join('/'))
        .sort()
      const eligible = allFiles.filter(
        (f) =>
          matchers.some((re) => re.test(f)) &&
          // workbox generateSW never precaches its own artifacts: the service
          // worker itself (sw.js) and the runtime chunk sw.js loads via
          // importScripts (workbox-<hash>.js, written at the dist root).
          f !== 'sw.js' &&
          !(f.startsWith('workbox-') && f.endsWith('.js') && !f.includes('/')),
      )
      expect(
        eligible.length,
        `globPatterns matched no built file (walked ${allFiles.length}); the walk or the translation broke`,
      ).toBeGreaterThan(0)
      for (const file of eligible) {
        const size = statSync(resolve(outDir, file)).size
        expect(
          size,
          `${file} is ${size} bytes, over the precache cap of ${cap} bytes: workbox silently drops it from sw.js, so offline play loses it. Raise maximumFileSizeToCacheInBytes in config/vite.config.ts or shrink the asset.`,
        ).toBeLessThanOrEqual(cap)
        expect(
          urls,
          `${file} matches the precache globPatterns but is missing from the generated sw.js manifest (${size} bytes vs cap ${cap}); the offline shell would miss it`,
        ).toContain(file)
      }
    } finally {
      rmSync(outDir, { recursive: true, force: true })
    }
  })
})
