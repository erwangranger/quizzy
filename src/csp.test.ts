// Content-Security-Policy guard for index.html (security L2). The policy pins
// the one inline script (the pre-paint theme bootstrap) by sha256 hash, so this
// test recomputes that hash from the file itself: editing the bootstrap without
// updating the CSP meta fails CI here instead of silently blocking the script
// in production. Same source-drift pattern as theme.test.ts.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8')

const cspMatch = html.match(/<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]*)"/)
const csp = cspMatch ? cspMatch[1] : ''

function directive(name: string): string[] {
  const d = csp.split(';').map((s) => s.trim())
  const found = d.find((s) => s === name || s.startsWith(`${name} `))
  return found ? found.split(/\s+/).slice(1) : []
}

describe('index.html Content-Security-Policy', () => {
  it('is declared as a meta tag', () => {
    expect(cspMatch).not.toBeNull()
  })

  it('defaults to self', () => {
    expect(directive('default-src')).toEqual(["'self'"])
  })

  it('pins the inline bootstrap script by its recomputed sha256 hash', () => {
    // Inline scripts are the <script> blocks with no attributes. Module scripts
    // (src=...) are loaded from 'self' and need no hash.
    const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1])
    expect(inline).toHaveLength(1)
    const hash = `sha256-${createHash('sha256').update(inline[0], 'utf8').digest('base64')}`
    expect(directive('script-src')).toContain(`'${hash}'`)
  })

  it('never allows eval or unhashed inline scripts', () => {
    const scriptSrc = directive('script-src')
    expect(scriptSrc).not.toContain("'unsafe-inline'")
    expect(scriptSrc).not.toContain("'unsafe-eval'")
    expect(csp).not.toContain("'unsafe-eval'")
  })

  it('allows gtag, Google Fonts and the ?bank= remote fetch', () => {
    expect(directive('script-src')).toContain('https://www.googletagmanager.com')
    expect(directive('style-src')).toContain('https://fonts.googleapis.com')
    expect(directive('font-src')).toContain('https://fonts.gstatic.com')
    expect(directive('connect-src')).toContain('https:')
    expect(directive('connect-src')).toContain('https://www.googletagmanager.com')
    // gtag's analytics beacon is a 1x1 image request to googletagmanager.com
    expect(directive('img-src')).toEqual(["'self'", 'data:', 'https://www.googletagmanager.com'])
  })
})
