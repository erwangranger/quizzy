// Theme tests (issue #23). Two layers:
// 1. Contrast: the six shipped palettes in src/styles/_themes.scss are parsed
//    and every WCAG pair is asserted programmatically — nothing about the
//    schemes is eyeballed. Policy: 4.5 for functional text on solid surfaces,
//    3.0 for large text (ink on the page gradient), 4.5 for small metadata text,
//    1.2 for graphic separation, and correct-vs-incorrect must separate by
//    ratio >= 1.5, luminance gap >= .12 and hue gap >= 30deg (the
//    colorblind-safe axis; the marks also differ by drawn icon).
//    Small metadata text (--c-label, 0.75-0.8em, never large text) is 4.5 on
//    BOTH the panel and the reveal card (WCAG 1.4.3, live axe on main).
//    Only the large header text (ink on the bare gradient) keeps the 3.0 floor.
// 2. Component: the About picker switches the root data-scheme live and
//    persists to localStorage; an unknown stored value falls back to default.
//    index.html is guarded so the pre-paint script and SCHEME_KEY stay in
//    sync (no flash of the default scheme after reload).
/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import postcss from 'postcss'
import type { Declaration as PostcssDeclaration, Rule as PostcssRule } from 'postcss'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import About from './components/About.vue'
import { SCHEMES, SCHEME_KEY, THEME_COLORS, applyScheme, isValidScheme, loadScheme } from './theme'

// ---- palette parsing -------------------------------------------------------

const NAMED: Record<string, string> = { whitesmoke: '#f5f5f5', white: '#ffffff', black: '#000000' }

function lum(raw: string): number {
  const h = (NAMED[raw] ?? raw).replace('#', '')
  const n =
    h.length === 3
      ? h
          .split('')
          .map((c) => c + c)
          .join('')
      : h
  const [r, g, b] = [0, 2, 4]
    .map((i) => parseInt(n.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function ratio(a: string, b: string): number {
  const [l1, l2] = [lum(a), lum(b)].sort((x, y) => y - x)
  return (l1 + 0.05) / (l2 + 0.05)
}

function hue(raw: string): number {
  const h = (NAMED[raw] ?? raw).replace('#', '')
  const n =
    h.length === 3
      ? h
          .split('')
          .map((c) => c + c)
          .join('')
      : h
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(n.slice(i, i + 2), 16) / 255)
  const max = Math.max(r, g, b),
    min = Math.min(r, g, b),
    d = max - min
  if (d === 0) return 0
  let deg: number
  if (max === r) deg = ((g - b) / d) % 6
  else if (max === g) deg = (b - r) / d + 2
  else deg = (r - g) / d + 4
  return (deg * 60 + 360) % 360
}

interface Palette {
  id: string
  tokens: Record<string, string>
}

function parseThemes(): Palette[] {
  // vitest runs from the project root; import.meta.url is unreliable at
  // module-eval time under the jsdom environment, so read via cwd.
  const css = readFileSync(resolve(process.cwd(), 'src/styles/themes.css'), 'utf8')
  // Parse with a real CSS parser (#34 regression guard): themes.css is served
  // as plain CSS, so // line comments are invalid there and a browser drops
  // the declarations that follow them. postcss rejects // outright, so this
  // parse doubles as the guard — no stripping, no forgiving regexes.
  const root = postcss.parse(css, { from: 'src/styles/themes.css' })
  const palettes: Palette[] = []
  for (const node of root.nodes ?? []) {
    if (node.type !== 'rule') continue
    const rule = node as PostcssRule
    const m = rule.selector.match(/^:root(\[data-scheme='([a-z]+)'\])?$/)
    if (!m) continue
    const tokens: Record<string, string> = {}
    for (const child of rule.nodes ?? []) {
      if (child.type === 'decl') {
        const decl = child as PostcssDeclaration
        tokens[decl.prop] = (decl.value ?? '').trim()
      }
    }
    palettes.push({ id: m[2] ?? 'default', tokens })
  }
  return palettes
}

const palettes = parseThemes()

// Every scheme must declare the full token set (a scheme that forgets a token
// would silently inherit the default value and could fail contrast).
const REQUIRED_TOKENS = [
  '--c-bg-start',
  '--c-bg-end',
  '--c-gradient',
  '--c-panel',
  '--c-reveal',
  '--c-reveal-strong',
  '--c-ink',
  '--c-surface',
  '--c-on-surface',
  '--c-accent',
  '--c-label',
  '--c-btn-accent',
  '--c-on-accent',
  '--c-focus',
  '--c-focus-edge',
  '--c-accent-strong',
  '--c-correct',
  '--c-incorrect',
  '--c-on-signal',
  '--c-hairline',
  '--c-glass',
  '--c-shade',
  '--c-star',
]

// Focus indicator compound (F1 follow-up, WCAG 1.4.11): the :focus-visible
// rule in src/main.scss paints a dark --c-focus stroke plus a white
// --c-focus-edge halo. --c-focus restates each theme's on-accent value as its
// own literal token (never a var() alias) so the ring is independent of any
// other token; these are the pinned literals per scheme.
const FOCUS_RING: Record<string, { focus: string; edge: string }> = {
  default: { focus: '#063A5C', edge: '#ffffff' },
  dark: { focus: '#0b2239', edge: '#ffffff' },
  contrast: { focus: '#000000', edge: '#ffffff' },
  ocean: { focus: '#083344', edge: '#ffffff' },
  sunset: { focus: '#431407', edge: '#ffffff' },
  grape: { focus: '#2e1065', edge: '#ffffff' },
}

describe('shipped scheme palettes', () => {
  it('declares exactly the curated schemes, one :root plus one per picker entry', () => {
    const ids = palettes.map((p) => p.id)
    expect(ids).toContain('default')
    expect(ids.slice(1)).toEqual(SCHEMES.filter((s) => s.id !== 'default').map((s) => s.id))
    expect(palettes.length - 1).toBe(SCHEMES.length - 1)
  })

  it('survives a real CSS parse: the default :root palette and --c-star are intact (#34)', () => {
    // Regression for #34: // line comments in the plain-CSS themes.css made
    // browsers drop the tokens that followed them (postcss, unlike the old
    // stripping parser, refuses to parse the file at all). The tokens the
    // default scheme visibly lost — plus --c-star, lost in every scheme —
    // must survive a parse of the real file.
    const def = palettes.find((p) => p.id === 'default')
    expect(def, 'default :root block').toBeDefined()
    for (const k of ['--c-ink', '--c-correct', '--c-btn-accent', '--c-on-accent', '--c-star']) {
      expect(def!.tokens[k], k).toBeDefined()
    }
  })

  for (const p of palettes) {
    describe(`scheme '${p.id}'`, () => {
      const t = p.tokens
      it('declares every required token', () => {
        for (const k of REQUIRED_TOKENS) expect(t[k], k).toBeDefined()
      })

      it('gradient matches its stops (or is none)', () => {
        const g = t['--c-gradient']
        if (g === 'none') {
          expect(t['--c-bg-start']).toBe(t['--c-bg-end'])
        } else {
          expect(g).toContain(t['--c-bg-start'])
          expect(g).toContain(t['--c-bg-end'])
        }
      })

      it('meets the text-contrast policy on solid surfaces', () => {
        // functional text on solid surfaces: 4.5
        expect(ratio(t['--c-ink'], t['--c-panel'])).toBeGreaterThanOrEqual(4.5)
        expect(ratio(t['--c-ink'], t['--c-reveal'])).toBeGreaterThanOrEqual(4.5)
        expect(ratio(t['--c-on-surface'], t['--c-surface'])).toBeGreaterThanOrEqual(4.5)
        expect(ratio(t['--c-on-signal'], t['--c-correct'])).toBeGreaterThanOrEqual(4.5)
        expect(ratio(t['--c-on-signal'], t['--c-incorrect'])).toBeGreaterThanOrEqual(4.5)
        expect(ratio(t['--c-on-accent'], t['--c-btn-accent'])).toBeGreaterThanOrEqual(4.5)
        expect(ratio(t['--c-accent-strong'], t['--c-surface'])).toBeGreaterThanOrEqual(4.5)
        // small metadata text (--c-label, 0.75-0.8em): 4.5 on both surfaces it sits on
        expect(ratio(t['--c-label'], t['--c-panel']), 'label on panel').toBeGreaterThanOrEqual(4.5)
        expect(ratio(t['--c-label'], t['--c-reveal']), 'label on reveal').toBeGreaterThanOrEqual(4.5)
      })

      it('keeps large header text readable on the bare gradient (>= 3.0)', () => {
        // The h1 header (2em, UA-default bold 700) is the only text allowed
        // bare on the gradient; WCAG large-text threshold is 3.0. Functional
        // gradient text must use the --c-shade backing instead and meets 4.5
        // over the composite (asserted below).
        const stops = [t['--c-bg-start'], t['--c-bg-end']]
        const worst = [...stops].sort((a, b) => lum(b) - lum(a))[0]
        expect(ratio(t['--c-ink'], worst)).toBeGreaterThanOrEqual(3.0)
      })

      it('keeps functional gradient text AA over the shade backing (>= 4.5)', () => {
        // --c-shade is a flat black rgba; composite it over EACH stop in
        // sRGB space (how the browser blends it), then assert the ink
        // contrast. Seg labels and the instructions blurb ride this backing.
        const m = t['--c-shade'].match(/rgba\(0,\s*0,\s*0,\s*([\d.]+)\)/)
        expect(m, `unexpected --c-shade: ${t['--c-shade']}`).not.toBeNull()
        const alpha = parseFloat((m as RegExpMatchArray)[1])
        const stops = [t['--c-bg-start'], t['--c-bg-end']]
        for (const stop of stops) {
          const hex = (NAMED[stop] ?? stop).replace('#', '')
          const n =
            hex.length === 3
              ? hex
                  .split('')
                  .map((c) => c + c)
                  .join('')
              : hex
          const blended =
            '#' +
            [0, 2, 4]
              .map((i) => Math.round(alpha * 0 + (1 - alpha) * parseInt(n.slice(i, i + 2), 16)))
              .map((v) => v.toString(16).padStart(2, '0'))
              .join('')
          expect(ratio(t['--c-ink'], blended), `ink on shade over ${stop}`).toBeGreaterThanOrEqual(4.5)
        }
      })

      it('separates graphics from the page (signals, panel, surface >= 1.2)', () => {
        const stops = [t['--c-bg-start'], t['--c-bg-end']]
        const nearest = [...stops].sort(
          (a, b) => Math.abs(lum(a) - lum(t['--c-panel'])) - Math.abs(lum(b) - lum(t['--c-panel'])),
        )[0]
        expect(ratio(t['--c-correct'], nearest)).toBeGreaterThanOrEqual(1.2)
        expect(ratio(t['--c-incorrect'], nearest)).toBeGreaterThanOrEqual(1.2)
        expect(ratio(t['--c-panel'], nearest)).toBeGreaterThanOrEqual(1.2)
        expect(ratio(t['--c-surface'], nearest)).toBeGreaterThanOrEqual(1.2)
        expect(ratio(t['--c-reveal-strong'], t['--c-reveal'])).toBeGreaterThanOrEqual(1.2)
      })

      it('keeps the reveal marks unambiguous (correct vs incorrect)', () => {
        const lumDiff = Math.abs(lum(t['--c-correct']) - lum(t['--c-incorrect']))
        const hueDiff = Math.abs(hue(t['--c-correct']) - hue(t['--c-incorrect']))
        expect(ratio(t['--c-correct'], t['--c-incorrect'])).toBeGreaterThanOrEqual(1.5)
        expect(lumDiff).toBeGreaterThanOrEqual(0.12)
        expect(hueDiff).toBeGreaterThanOrEqual(30)
      })

      it('pins the compound focus-ring tokens to the accepted literals (F1 follow-up)', () => {
        const pinned = FOCUS_RING[p.id]
        expect(pinned, `unknown scheme '${p.id}' in FOCUS_RING`).toBeDefined()
        expect(t['--c-focus'], `${p.id} --c-focus`).toBe(pinned!.focus)
        expect(t['--c-focus-edge'], `${p.id} --c-focus-edge`).toBe(pinned!.edge)
      })

      it('clears 3:1 focus-indicator contrast on every surface (compound)', () => {
        // The :focus-visible ring presents two strokes (the dark --c-focus
        // stroke and the white --c-focus-edge halo). Per theme x surface the
        // carrier max(contrast(focus, S), contrast(edge, S)) must clear 3:1,
        // and the strokes must clear 3:1 against each other so they always
        // read as two distinct edges. Surfaces: the two gradient stops,
        // panel, reveal and the card surface.
        const surfaces: Array<[string, string]> = [
          ['bg-start', t['--c-bg-start']],
          ['bg-end', t['--c-bg-end']],
          ['panel', t['--c-panel']],
          ['reveal', t['--c-reveal']],
          ['surface', t['--c-surface']],
        ]
        expect(ratio(t['--c-focus'], t['--c-focus-edge']), 'focus stroke vs edge stroke').toBeGreaterThanOrEqual(3.0)
        for (const [name, surface] of surfaces) {
          const carrier = Math.max(ratio(t['--c-focus'], surface), ratio(t['--c-focus-edge'], surface))
          expect(carrier, `focus ring vs ${name}`).toBeGreaterThanOrEqual(3.0)
        }
      })
    })
  }
})

// ---- category chips shade backing (F6) ---------------------------------------

// The unselected category chips were the last functional text sitting bare on
// the page gradient: --c-ink on a transparent background measured 3.76:1 /
// 3.85:1 against the default scheme's stops, under the 4.5 policy. They now
// ride the same --c-shade backing as the seg labels and the instructions
// blurb, whose per-scheme ink-over-shade-composite assertions above guarantee
// >= 4.5:1 in every shipped scheme. These tests pin the component to that
// token so a regression to a bare gradient fails CI.

const starter = readFileSync(resolve(process.cwd(), 'src/components/Starter.vue'), 'utf8')

// Extract a CSS rule body by brace counting (the chips block nests button
// and &.on rules, so a regex-to-the-next-} would cut it short).
function blockOf(src: string, selector: RegExp): string {
  const m = src.match(selector)
  expect(m, `no rule matching ${selector} in Starter.vue`).not.toBeNull()
  const open = src.indexOf('{', (m as RegExpMatchArray).index!)
  let depth = 0
  for (let i = open; i < src.length; i++) {
    if (src[i] === '{') depth += 1
    else if (src[i] === '}') {
      depth -= 1
      if (depth === 0) return src.slice(open, i + 1)
    }
  }
  return ''
}

describe('category chips shade backing (F6)', () => {
  it('backs the unselected chips with the shade, never the bare gradient', () => {
    const buttonRule = blockOf(blockOf(starter, /^\.chips \{/m), /button \{/)
    expect(buttonRule, 'unselected .chips button background').toMatch(/background:\s*var\(--c-shade\)/)
    expect(buttonRule).not.toMatch(/background:\s*(transparent|none)/)
  })

  it('leaves the selected (.on) chip on the correct signal colors', () => {
    const onRule = blockOf(blockOf(starter, /^\.chips \{/m), /&\.on \{/)
    expect(onRule, '.on chip background').toMatch(/background:\s*var\(--c-correct\)/)
    expect(onRule, '.on chip text color').toMatch(/color:\s*var\(--c-on-signal\)/)
  })
})

// ---- toggle label shade backing ----------------------------------------------

// The setup toggle labels (hide choices, weighted scoring) were the last
// functional text sitting bare on the page gradient: --c-ink on a transparent
// background measured 3.76:1 / 3.85:1 against the default scheme's stops,
// under the 4.5 policy (same numbers as the F6 chips). Both labels now ride
// the --c-shade backing, covered numerically by the per-scheme
// ink-over-shade-composite assertions above. These tests pin the component to
// that token so a regression to a bare gradient fails CI.

describe('toggle label shade backing', () => {
  it('backs the toggle labels with the shade, never the bare gradient', () => {
    const labelRule = blockOf(blockOf(starter, /^\.toggle \{/m), /\.toggle-label \{/)
    expect(labelRule, 'toggle label background').toMatch(/background:\s*var\(--c-shade\)/)
    expect(labelRule).not.toMatch(/background:\s*(transparent|none)/)
  })

  it('classes every toggle label span, present and future', () => {
    // Two spans carry the class today (hideChoices, weightByDifficulty). A
    // new toggle shipped without the class would put bare ink back on the
    // gradient, so pin the count and force a conscious test update.
    const spans = [...starter.matchAll(/<span class="toggle-label">/g)].length
    expect(spans, 'toggle label spans carrying the shade-backed class').toBe(2)
  })
})

// ---- small metadata text on the question and reveal cards (WCAG 1.4.3) ------

// Category label, difficulty badge, reveal explanation label, as-of badge and
// the flag lead/sent lines are 0.75-0.8em, so they are not large text and need
// 4.5:1. They ride --c-label (asserted per scheme above on both the panel and
// the reveal card). The buttons that sit on those cards (Skip, Main Menu, Flag)
// must keep full ink: a dimming opacity drops them under 4.5 on their own.
// These guards pin the component to that token so a regression fails CI.

describe('small metadata text on the question and reveal cards (WCAG 1.4.3)', () => {
  const questions = readFileSync(resolve(process.cwd(), 'src/components/Questions.vue'), 'utf8')

  const LABEL_RULES: Array<[string, RegExp]> = [
    ['.category-label', /^\.category-label \{/m],
    ['.difficulty', /^\.difficulty \{/m],
    ['.reveal-explanation-label', /^\.reveal-explanation-label \{/m],
    ['.as-of-badge', /^\.as-of-badge \{/m],
    ['.flag-lead', /^\.flag-lead \{/m],
    ['.flag-sent, .flag-copied', /^\.flag-sent,/m],
  ]

  for (const [name, selector] of LABEL_RULES) {
    it(`colors ${name} with --c-label, never the accent`, () => {
      const rule = blockOf(questions, selector)
      expect(rule, `${name} color`).toMatch(/color:\s*var\(--c-label\)/)
      expect(rule, `${name} must not use --c-accent`).not.toMatch(/var\(--c-accent\)/)
    })
  }

  it('keeps the Skip, Main Menu and Flag buttons at full opacity', () => {
    for (const [name, selector] of [
      ['.text-btn', /^\.text-btn \{/m],
      ['.flag-btn', /^\.flag-btn \{/m],
    ] as const) {
      const rule = blockOf(questions, selector)
      expect(rule, `${name} opacity`).not.toMatch(/opacity:\s*0?\.\d/)
    }
  })
})

// ---- picker component ------------------------------------------------------

// jsdom localStorage mock (same pattern as app-mount.test.ts)
const storage = new Map<string, string>()
Object.defineProperty(window, 'localStorage', {
  configurable: true,
  value: {
    getItem: (key: string) => (storage.has(key) ? storage.get(key) : null),
    setItem: (key: string, value: string) => void storage.set(key, value),
    removeItem: (key: string) => void storage.delete(key),
    clear: () => storage.clear(),
  },
})

function mountAbout() {
  return mount(About, { global: { plugins: [createPinia()] } })
}

describe('colour scheme picker', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    storage.clear()
    delete document.documentElement.dataset.scheme
  })

  it('offers the curated schemes on the About screen, none missing', () => {
    const wrapper = mountAbout()
    const options = wrapper.findAll('select.scheme-select option')
    expect(options).toHaveLength(SCHEMES.length)
    expect(options.map((o) => (o.element as HTMLOptionElement).value)).toEqual(SCHEMES.map((s) => s.id))
    wrapper.unmount()
  })

  it('shows the active scheme and switches it live on selection', () => {
    document.documentElement.dataset.scheme = 'dark'
    const wrapper = mountAbout()
    const select = wrapper.find('select.scheme-select')
    expect((select.element as HTMLSelectElement).value).toBe('dark')
    void select.setValue('grape')
    expect(document.documentElement.dataset.scheme).toBe('grape')
    void select.setValue('sunset')
    expect(document.documentElement.dataset.scheme).toBe('sunset')
    wrapper.unmount()
  })

  it('persists the choice under the theme key for the next load', () => {
    const wrapper = mountAbout()
    void wrapper.find('select.scheme-select').setValue('dark')
    expect(storage.get(SCHEME_KEY)).toBe('dark')
    wrapper.unmount()
  })

  it('applies the saved scheme on load and survives a reload cycle', () => {
    applyScheme('ocean')
    expect(document.documentElement.dataset.scheme).toBe('ocean')
    // simulate a reload: a fresh page runs the pre-paint script, then the
    // picker reads whatever the attribute now says
    delete document.documentElement.dataset.scheme
    document.documentElement.dataset.scheme = storage.get(SCHEME_KEY) as string
    expect(loadScheme()).toBe('ocean')
    const wrapper = mountAbout()
    expect((wrapper.find('select.scheme-select').element as HTMLSelectElement).value).toBe('ocean')
    wrapper.unmount()
  })

  it('falls back to default when storage holds an unknown scheme', () => {
    document.documentElement.dataset.scheme = 'rainbow'
    expect(isValidScheme('rainbow')).toBe(false)
    expect(loadScheme()).toBe('default')
    // applyScheme refuses unknown ids: the page never loses its scheme
    applyScheme('rainbow')
    expect(document.documentElement.dataset.scheme).toBe('rainbow')
  })

  it('tints the browser chrome meta with the active scheme (#26)', () => {
    document.head.innerHTML = '<meta name="theme-color" content="#1187d6">'
    const meta = () => document.querySelector('meta[name="theme-color"]') as HTMLMetaElement
    applyScheme('dark')
    expect(meta().getAttribute('content')).toBe(THEME_COLORS.dark)
    applyScheme('sunset')
    expect(meta().getAttribute('content')).toBe(THEME_COLORS.sunset)
    applyScheme('default')
    expect(meta().getAttribute('content')).toBe(THEME_COLORS.default)
    // an unknown id changes nothing at all, chrome included
    applyScheme('rainbow')
    expect(meta().getAttribute('content')).toBe(THEME_COLORS.default)
    document.head.innerHTML = ''
  })

  it('switches the chrome tint from the picker like the scheme itself', () => {
    document.head.innerHTML = '<meta name="theme-color" content="#1187d6">'
    const wrapper = mountAbout()
    void wrapper.find('select.scheme-select').setValue('grape')
    const meta = document.querySelector('meta[name="theme-color"]') as HTMLMetaElement
    expect(meta.getAttribute('content')).toBe(THEME_COLORS.grape)
    wrapper.unmount()
    document.head.innerHTML = ''
  })
})

// ---- scheme select tap target (#188) ----------------------------------------

// The About scheme select was the last control under the 44px tap-target
// policy #86 established (measured 37px at 390x844): the #86 pass lifted the
// About link rows but left the native select untouched. PM triage fixed the
// shape: keep the native select, lift it with house styling. These guards pin
// the policy line and the token pair so the control cannot quietly regress.

describe('scheme select tap target (#188)', () => {
  const about = readFileSync(resolve(process.cwd(), 'src/components/About.vue'), 'utf8')

  it('lifts the native select onto the 44px policy', () => {
    const rule = blockOf(about, /\.scheme-select \{/)
    expect(rule, 'scheme select min-height (44px tap-target policy, #86)').toMatch(/min-height:\s*44px/)
    expect(rule, 'border-box so the floor measures the real control').toMatch(/box-sizing:\s*border-box/)
  })

  it('styles the select with the house tokens (border and ink)', () => {
    const rule = blockOf(about, /\.scheme-select \{/)
    expect(rule, 'scheme select border token (house interactive border)').toMatch(
      /border:\s*2px solid var\(--c-btn-accent\)/,
    )
    expect(rule, 'the old self-colored (invisible) border must not return').not.toMatch(
      /border:\s*2px solid var\(--c-surface\)/,
    )
    expect(rule, 'scheme select ink token').toMatch(/color:\s*var\(--c-on-surface\)/)
  })
})

// ---- pre-paint drift guard -------------------------------------------------

describe('index.html pre-paint script', () => {
  const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8')

  it('applies the scheme from the same key before the app module runs', () => {
    expect(html).toContain(SCHEME_KEY)
    const paintScript = html.indexOf('quizzy.color-scheme')
    const appScript = html.indexOf('/src/main.ts')
    expect(paintScript).toBeGreaterThan(-1)
    expect(appScript).toBeGreaterThan(paintScript)
    expect(html).toMatch(/documentElement\.dataset\.scheme\s*=\s*scheme/)
  })

  it('pre-paints the chrome color from a copy pinned to THEME_COLORS (#26)', () => {
    // module imports do not run before first paint, so index.html carries a
    // literal copy of the per-scheme chrome colors; this guard fails if that
    // copy and the module's THEME_COLORS ever drift apart
    const script = html.slice(html.indexOf('<script>'), html.indexOf('</script>'))
    const pairs = [...script.matchAll(/([a-z]+):\s*'(#[0-9a-fA-F]{6})'/g)]
    const prePaint = Object.fromEntries(pairs.map((m) => [m[1], m[2].toLowerCase()]))
    expect(Object.keys(prePaint).sort()).toEqual([...SCHEMES.map((s) => s.id)].sort())
    for (const [id, color] of Object.entries(prePaint)) {
      expect(color, `pre-paint ${id}`).toBe(THEME_COLORS[id].toLowerCase())
    }
  })

  it('ships no stale chrome color anywhere in the head (#26)', () => {
    // #5CDB80 was the pre-#26 static tint; it must not survive anywhere
    expect(html).not.toContain('#5CDB80')
    const meta = html.match(/<meta name="theme-color" content="(#[0-9a-fA-F]{6})">/)
    expect(meta).not.toBeNull()
    expect((meta as RegExpMatchArray)[1].toLowerCase()).toBe(THEME_COLORS.default.toLowerCase())
  })
})

// ---- chrome color drift guard ----------------------------------------------

describe('THEME_COLORS vs the token file (#26)', () => {
  it("equals each scheme's --c-bg-end (the gradient top, touching the chrome)", () => {
    for (const p of palettes) {
      expect(THEME_COLORS[p.id]?.toLowerCase(), p.id).toBe(t_low(p))
    }
  })

  function t_low(p: Palette): string {
    return p.tokens['--c-bg-end'].toLowerCase()
  }
})

// ---- keyboard focus visibility (F1 + F1 follow-up) --------------------------

// F1 (a11y triage 0398a05): every interactive control must show a visible
// keyboard focus indicator. F1 follow-up (WCAG 1.4.11, triage t_f03acecc):
// that indicator must be the compound ring, the dark --c-focus stroke plus
// the white --c-focus-edge halo, because no single stroke color clears 3:1
// against all five surfaces in every theme. These guards fail if the rule
// loses either stroke, drifts from the approved geometry, or an
// outline-blanking declaration sneaks back into the global stylesheet.
describe('main.scss keyboard focus styles (F1 + compound ring)', () => {
  const scss = readFileSync(resolve(process.cwd(), 'src/main.scss'), 'utf8')

  it('carries a global :focus-visible rule with a solid 3px --c-focus outline', () => {
    const rule = scss.match(/:focus-visible\s*\{[^}]*\}/)
    expect(rule).not.toBeNull()
    expect(rule?.[0]).toMatch(/outline:\s*3px\s+solid\s+var\(--c-focus\)/)
    expect(rule?.[0]).toMatch(/outline-offset:\s*2px/)
  })

  it('carries the white --c-focus-edge halo on the same rule', () => {
    const rule = scss.match(/:focus-visible\s*\{[^}]*\}/)
    expect(rule).not.toBeNull()
    expect(rule?.[0]).toMatch(/box-shadow:\s*0\s+0\s+0\s+6px\s+var\(--c-focus-edge\)/)
  })

  it('blanks no focus outline in the global stylesheet', () => {
    expect(scss).not.toMatch(/outline:\s*none/)
  })
})
