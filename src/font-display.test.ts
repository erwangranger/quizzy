// Font loading strategy guards (design review card t_6e958c63, PM triage
// 2026-12-13): both Google Fonts @imports must request font-display swap so
// first-visit body text paints in the fallback font instead of staying
// invisible (FOIT), and the .material-icons gate must exist so the icon
// ligatures never paint as raw words ("menu", "close", "star") before the
// icon font is confirmed available. Static-source pattern of
// pwa-fonts.test.ts, plus unit tests for the gate state machine.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { revealIconsWhenReady } from './fontGate'

const styles = readFileSync(resolve(process.cwd(), 'src/main.scss'), 'utf8')

describe('font loading strategy (card t_6e958c63)', () => {
  it('requests display=swap for the Quicksand @import', () => {
    expect(styles).toMatch(/css\?family=Quicksand:[^)']+&display=swap/)
  })

  it('requests display=swap for the Material Icons @import', () => {
    expect(styles).toMatch(/icon\?family=Material\+Icons&display=swap/)
  })

  it('holds .material-icons at size 0 while html lacks .icons-ready', () => {
    expect(styles).toContain('html:not(.icons-ready) .material-icons')
    const rule = styles.slice(styles.indexOf('html:not(.icons-ready)'))
    expect(rule).toContain('font-size: 0')
  })
})

type FakeFontState = {
  registered: boolean // the Google @import CSS landed: the face exists
  loaded: boolean // the woff2 finished downloading
  failLoads: boolean // every load() rejects (offline)
}

function fakeDoc(state: FakeFontState | null) {
  const classes: string[] = []
  const doc = {
    documentElement: { classList: { add: (name: string) => classes.push(name) } },
    fonts: state
      ? {
          ready: Promise.resolve(),
          check: () => state.loaded,
          load: async () => {
            if (!state.registered) return [] // no matching face registered yet
            if (state.failLoads) throw new Error('offline')
            state.loaded = true
            return [{}]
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

  it('reveals when the icon font is already available', async () => {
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
    const { doc, classes } = fakeDoc({ registered: true, loaded: false, failLoads: true })
    await revealIconsWhenReady(doc, instantPause)
    expect(classes).not.toContain('icons-ready')
  })

  it('gives up silently once the retry budget is spent', async () => {
    const { doc, classes } = fakeDoc({ registered: false, loaded: false, failLoads: false })
    await revealIconsWhenReady(doc, instantPause)
    expect(classes).not.toContain('icons-ready')
  })
})
