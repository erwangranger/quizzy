// Icon-font gate for Material Icons (design review card t_6e958c63). The
// ligature font paints each glyph as its raw word ("menu", "close", "star")
// until the woff2 lands, and font-display: swap lengthens that window, so
// main.scss holds .material-icons at size 0 while html lacks .icons-ready.
// This module lifts the gate only once the face is actually available:
// fonts.ready alone would also unhide a failed cold-offline load and paint
// the ligature words in the fallback font, and a single check() before the
// Google @import CSS has registered the face would leave the icons hidden
// forever. So each round: wait out in-flight loads, check, explicitly
// request the face (zero-size text may never trigger the download on its
// own), re-check, then pause and retry within a bounded budget. No
// FontFaceSet support (old engines) degrades to the ungated behavior. A
// face that never arrives (first offline visit, before the service worker
// has cached the font) keeps the gate up: hidden icons instead of visible
// nonsense words.
export const ICON_FONT_QUERY = '16px "Material Icons"'
export const MAX_ROUNDS = 60
const ROUND_PAUSE_MS = 250

type GateFontSet = {
  ready: Promise<unknown>
  check(query: string): boolean
  load(query: string): Promise<unknown[]>
}

type GateDocument = {
  documentElement: { classList: { add(name: string): void } }
  fonts?: GateFontSet
}

export async function revealIconsWhenReady(
  doc: GateDocument,
  pause: (ms: number) => Promise<void> = (ms) =>
    new Promise<void>((resolve) => setTimeout(resolve, ms)),
): Promise<void> {
  const reveal = () => doc.documentElement.classList.add('icons-ready')
  const fonts = doc.fonts
  if (!fonts) {
    reveal()
    return
  }
  for (let round = 0; round < MAX_ROUNDS; round += 1) {
    await fonts.ready
    if (fonts.check(ICON_FONT_QUERY)) {
      reveal()
      return
    }
    // load() with no registered face resolves empty instead of fetching, so
    // a Google CSS that lands after this module ran is picked up on a later
    // round; a rejected load (network error) keeps the gate up.
    await fonts.load(ICON_FONT_QUERY).catch(() => {})
    if (fonts.check(ICON_FONT_QUERY)) {
      reveal()
      return
    }
    await pause(ROUND_PAUSE_MS)
  }
}
