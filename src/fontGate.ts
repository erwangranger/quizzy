// Icon-font gate for Material Icons (design review cards t_6e958c63,
// t_a3e7cab0). The ligature font paints each glyph as its raw word ("menu",
// "close", "star") until the woff2 lands, and font-display: swap lengthens
// that window, so index.html holds .material-icons at size 0 while html
// lacks .icons-ready — inline there, NOT in main.scss, because a stylesheet
// does not apply while its render-blocking Google @import is pending or
// after a failed import, which is exactly the cold scenario the gate exists
// for. This module lifts the gate only once an ENUMERATED Material Icons
// FontFace reports status "loaded":
// - fonts.ready alone would also unhide a failed cold-offline load and paint
//   the ligature words in the fallback font, and
// - check() cannot be trusted: browsers report true for an UNREGISTERED
//   family too (the matcher falls back to the default font, which is always
//   "loaded"), so the first fonts.ready resolution before the Google CSS has
//   registered the face would lift the gate on an empty font set.
// So each round: wait out in-flight loads, enumerate faces, explicitly
// request the face (zero-size text may never trigger the download on its
// own), re-enumerate, then pause and retry within a bounded budget. No
// FontFaceSet support (old engines) degrades to the ungated behavior. A face
// that never arrives (first offline visit, before the service worker has
// cached the font) keeps the gate up: hidden icons instead of visible
// nonsense words.
export const ICON_FAMILY = 'Material Icons'
export const ICON_FONT_QUERY = '16px "Material Icons"'
export const MAX_ROUNDS = 60
const ROUND_PAUSE_MS = 250

type GateFontFace = {
  family: string
  status: string
}

type GateFontSet = {
  ready: Promise<unknown>
  check(query: string): boolean
  load(query: string): Promise<unknown[]>
  [Symbol.iterator](): Iterator<GateFontFace>
}

type GateDocument = {
  documentElement: { classList: { add(name: string): void } }
  fonts?: GateFontSet
}

// The reveal criterion (t_a3e7cab0 F1): face enumeration, never bare
// check(). A CSS-registered face may carry its family quoted (Google's
// @font-face uses 'Material Icons'), so strip quotes before matching.
const iconFaceLoaded = (fonts: GateFontSet): boolean =>
  [...fonts].some(
    (face) => face.family.replace(/["']/g, '') === ICON_FAMILY && face.status === 'loaded',
  )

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
    if (iconFaceLoaded(fonts)) {
      reveal()
      return
    }
    // load() with no registered face resolves empty instead of fetching, so
    // a Google CSS that lands after this module ran is picked up on a later
    // round; a rejected load (network error) keeps the gate up.
    await fonts.load(ICON_FONT_QUERY).catch(() => {})
    if (iconFaceLoaded(fonts)) {
      reveal()
      return
    }
    await pause(ROUND_PAUSE_MS)
  }
}
