// Font loading strategy guards (design review cards t_6e958c63, t_a3e7cab0,
// PM triage 2026-12-13): both Google Fonts @imports must request font-display
// swap so first-visit body text paints in the fallback font instead of
// staying invisible (FOIT), and the .material-icons gate must exist so the
// icon ligatures never paint as raw words ("menu", "close", "star") before
// an enumerated Material Icons FontFace reports status "loaded". The gate
// rule lives inline in index.html — main.scss sits below its own
// render-blocking Google @imports, so a rule there does not apply while the
// import is pending or after it fails (t_a3e7cab0 F2), exactly the cold
// scenarios the gate exists for. Static-source pattern of pwa-fonts.test.ts,
// plus unit tests for the gate state machine.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { revealIconsWhenReady } from './fontGate'

const styles = readFileSync(resolve(process.cwd(), 'src/main.scss'), 'utf8')
const indexHtml = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8')

describe('font loading strategy (card t_6e958c63)', () => {
  it('requests display=swap for the Quicksand @import', () => {
    expect(styles).toMatch(/css\?family=Quicksand:[^)']+&display=swap/)
  })

  it('requests display=swap for the Material Icons @import', () => {
    expect(styles).toMatch(/icon\?family=Material\+Icons&display=swap/)
  })

  it('holds .material-icons at size 0 while html lacks .icons-ready', () => {
    // Inline in index.html, so the rule is in force from first paint without
    // any third-party fetch (t_a3e7cab0 F2: inside main.scss the rule sits
    // behind the render-blocking @import chain and never applies cold).
    expect(indexHtml).toContain('html:not(.icons-ready) .material-icons')
    const rule = indexHtml.slice(indexHtml.indexOf('html:not(.icons-ready)'))
    expect(rule).toContain('font-size: 0')
  })

  it('keeps the gate rule out of main.scss (t_a3e7cab0 F2)', () => {
    // A regression back into main.scss would shadow the rule behind the
    // render-blocking Google @imports again; it must live only in index.html.
    // Match the rule's selector, not the bare token: main.scss's pointer
    // comment is allowed to name the gate class.
    expect(styles).not.toContain('html:not(.icons-ready)')
  })
})

// Browser-accurate fake (t_a3e7cab0 F1): document.fonts.check() reports TRUE
// for an UNREGISTERED family (the font matcher falls back to the default
// font, which is always "loaded"); only a registered face's status can make
// it false. The earlier fake encoded the opposite semantics and so passed a
// gate that real browsers reveal on an empty font set. The fake FontFaceSet
// is iterable, and the registered face's family carries the quotes Google's
// @font-face uses, so the gate's quote-stripping match stays pinned.
type FakeFontState = {
  registered: boolean // the Google @import CSS landed: the face exists
  loaded: boolean // the woff2 finished downloading
  failLoads: boolean // every load() rejects (offline): face status "error"
  foreignLoaded?: boolean // an unrelated family (Quicksand) is loaded
}

const ICON_FAMILY_QUOTED = '"Material Icons"'

function fakeDoc(state: FakeFontState | null) {
  const classes: string[] = []
  const faceStatus = (s: FakeFontState) =>
    s.loaded ? 'loaded' : s.failLoads ? 'error' : 'unloaded'
  const doc = {
    documentElement: { classList: { add: (name: string) => classes.push(name) } },
    fonts: state
      ? {
          ready: Promise.resolve(),
          check: () => !state.registered || state.loaded,
          load: async () => {
            if (!state.registered) return [] // no matching face registered yet
            if (state.failLoads) throw new Error('offline')
            state.loaded = true
            return [{}]
          },
          *[Symbol.iterator]() {
            if (state.registered) {
              yield { family: ICON_FAMILY_QUOTED, status: faceStatus(state) }
            }
            if (state.foreignLoaded) {
              yield { family: 'Quicksand', status: 'loaded' }
            }
          },
        }
      : undefined,
  }
  return { doc, classes }
}

const instantPause = async () => {}

describe('revealIconsWhenReady', () => {
  it('reveals immediately when the FontFaceSet API is missing', async () => {
    const { doc, classes } = fakeDoc(null)
    await revealIconsWhenReady(doc, instantPause)
    expect(classes).toContain('icons-ready')
  })

  it('reveals once an enumerated Material Icons face reports loaded', async () => {
    // The fake's face family is quoted ('"Material Icons"'), so this also
    // pins the quote-stripping in the reveal criterion.
    const { doc, classes } = fakeDoc({ registered: true, loaded: true, failLoads: false })
    await revealIconsWhenReady(doc, instantPause)
    expect(classes).toContain('icons-ready')
  })

  it('requests the face and reveals once it loads', async () => {
    const { doc, classes } = fakeDoc({ registered: true, loaded: false, failLoads: false })
    await revealIconsWhenReady(doc, instantPause)
    expect(classes).toContain('icons-ready')
  })

  it('retries until a late Google CSS registers the face', async () => {
    const state = { registered: false, loaded: false, failLoads: false }
    const { doc, classes } = fakeDoc(state)
    let rounds = 0
    const latePause = async () => {
      rounds += 1
      if (rounds >= 2) state.registered = true // the @import CSS finally landed
    }
    await revealIconsWhenReady(doc, latePause)
    expect(classes).toContain('icons-ready')
  })

  it('never reveals when every load fails (cold offline visit)', async () => {
    // The registered face's status is "error" here; the criterion demands
    // "loaded", so the gate holds (hidden icons, no ligature words).
    const { doc, classes } = fakeDoc({ registered: true, loaded: false, failLoads: true })
    await revealIconsWhenReady(doc, instantPause)
    expect(classes).not.toContain('icons-ready')
  })

  it('never reveals on zero faces even though unregistered check() reads true (t_a3e7cab0 F1)', async () => {
    // Browser semantics: with no registered face, check() reports true
    // (default-font fallback), and the first fonts.ready resolution lands
    // before the Google CSS registers anything. The gate must hold through
    // the whole retry budget instead of revealing on the empty font set.
    const { doc, classes } = fakeDoc({ registered: false, loaded: false, failLoads: false })
    await revealIconsWhenReady(doc, instantPause)
    expect(classes).not.toContain('icons-ready')
  })

  it('holds the gate when only an unrelated family is loaded (t_a3e7cab0 F1)', async () => {
    const { doc, classes } = fakeDoc({
      registered: false,
      loaded: false,
      failLoads: false,
      foreignLoaded: true,
    })
    await revealIconsWhenReady(doc, instantPause)
    expect(classes).not.toContain('icons-ready')
  })
})
