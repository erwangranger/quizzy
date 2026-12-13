// PWA offline-fonts guard (#36): the service worker's runtimeCaching must
// cover BOTH Google Fonts origins. The stylesheets are served from
// fonts.googleapis.com but the woff2 binaries they reference live on
// fonts.gstatic.com; caching only the CSS means every offline launch loses
// the brand font and Material Icons ligatures render as literal text
// ("menu", "close", "star"). Same source-drift pattern as theme.test.ts's
// index.html guard.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const config = readFileSync(resolve(process.cwd(), 'config/vite.config.ts'), 'utf8')

describe('service worker Google Fonts runtime caching (#36)', () => {
  it('caches the font stylesheets from fonts.googleapis.com', () => {
    // the config source carries the regex-escaped origin
    expect(config).toContain('fonts\\.googleapis\\.com')
    expect(config).toContain("'google-fonts-cache'")
  })

  it('caches the woff2 binaries from fonts.gstatic.com or they never load offline', () => {
    expect(config).toContain('fonts\\.gstatic\\.com')
    const gstatic = config.indexOf('fonts\\.gstatic')
    const block = config.slice(gstatic, gstatic + 400)
    expect(block).toContain("handler: 'CacheFirst'")
    // woff2 responses can be opaque (cors mode quirks), so accept 0 and 200
    expect(block).toContain('statuses: [0, 200]')
    expect(block).toContain("'google-fonts-webfonts'")
  })

  it('keeps woff2 in the precache glob for self-hosted font files', () => {
    expect(config).toMatch(/globPatterns:\s*\[[^\]]*woff2/s)
  })
})
