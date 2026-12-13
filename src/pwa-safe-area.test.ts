// PWA safe-area pins (issue #187, design review t_8cbf9392): the app
// advertises standalone install (apple meta tags + manifest display:
// standalone) but rendered into the iOS system chrome. These source-level
// pins keep the viewport-fit opt-in, the env(safe-area-inset-*) offsets and
// the dynamic-viewport body height from drifting back out of the
// stylesheets. jsdom computes no env() values, so the assertions are
// structural, in the style of theme.test.ts's main.scss guards.
/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const read = (path: string): string => readFileSync(resolve(process.cwd(), path), 'utf8')

// Extract a (possibly nested) SCSS rule by brace counting, the same approach
// theme.test.ts uses for the Starter chips block: a regex-to-the-next-}
// would cut every block that nests &-rules short.
function blockOf(src: string, selector: string): string {
  const start = src.indexOf(selector)
  if (start === -1) return ''
  const open = src.indexOf('{', start)
  let depth = 0
  for (let i = open; i < src.length; i++) {
    if (src[i] === '{') depth++
    else if (src[i] === '}') {
      depth--
      if (depth === 0) return src.slice(start, i + 1)
    }
  }
  return ''
}

describe('PWA safe-area handling (installed standalone surface)', () => {
  it('opts the layout into viewport-fit=cover', () => {
    const html = read('index.html')
    const viewport = html.match(/<meta name="viewport" content="([^"]*)"/)?.[1] ?? ''
    expect(viewport).toContain('viewport-fit=cover')
  })

  it('sizes body to the dynamic viewport, keeping the 100vh fallback ahead of it', () => {
    const scss = read('src/main.scss')
    const vh = scss.indexOf('height: 100vh;')
    const dvh = scss.indexOf('height: 100dvh;')
    expect(vh).toBeGreaterThanOrEqual(0)
    expect(dvh).toBeGreaterThan(vh)
  })

  it('keeps the fixed About button clear of the status bar and the notch', () => {
    const button = blockOf(read('src/App.vue'), '.about-button {')
    expect(button).toContain('top: .25em;')
    expect(button).toContain('top: calc(.25em + env(safe-area-inset-top));')
    expect(button).toContain('right: .5em;')
    expect(button).toContain('right: calc(.5em + env(safe-area-inset-right));')
  })

  it('pads the container for the home indicator, status bar and landscape notch', () => {
    const container = blockOf(read('src/App.vue'), '.container {')
    expect(container).toContain('padding-bottom: 2em;')
    expect(container).toContain('padding-bottom: calc(2em + env(safe-area-inset-bottom));')
    expect(container).toContain('padding-top: env(safe-area-inset-top);')
    expect(container).toContain('padding-right: env(safe-area-inset-right);')
    expect(container).toContain('padding-left: env(safe-area-inset-left);')
  })

  it('keeps the update banner controls above the home indicator in both breakpoints', () => {
    const prompt = read('src/components/UpdatePrompt.vue')
    expect(prompt).toContain('padding-bottom: calc(0.75em + env(safe-area-inset-bottom));')
    expect(prompt).toContain('padding-bottom: calc(0.6em + env(safe-area-inset-bottom));')
  })
})
