// Shareable deck links. A shipped quiz is a file in the public folder, so its
// link is short: ?bank=<file name>. A pasted or uploaded deck has no file, so
// it travels inside the URL itself (?bank=z.<deflate+base64url>) and opens from
// any device with no backend. The link is absolute and points at the app's
// own deployed URL (same base rule as the post-game share: origin + pathname
// on https, the public app URL inside Capacitor/localhost), never at whatever
// ?bank= the sender happens to be sitting on.
import { BANK_PARAM, encodeInlineBank } from './customBank'
import { customQuizzes } from './shippedBanks'

const DEFAULT_APP_URL = 'https://erwangranger.github.io/quizzy/'
// Past this many characters a link starts to break in chat apps, SMS and some
// URL shorteners (browsers themselves cope with far more). The link is still
// shown and copyable; the UI just warns.
export const LINK_WARN_LENGTH = 2000

export interface DeckLink {
  url: string
  length: number
  long: boolean
}

export interface DeckLinkLocation {
  protocol: string
  origin: string
  pathname: string
}

export function deckLinkBase(loc: DeckLinkLocation = window.location): string {
  const base =
    loc.protocol === 'https:'
      ? `${loc.origin}${loc.pathname}`
      : ((import.meta.env.VITE_PUBLIC_APP_URL as string | undefined) ?? DEFAULT_APP_URL)
  return base.split(/[?#]/, 1)[0]
}

// Builds the link for deck JSON text. The JSON is re-serialized minified, so
// whitespace in a pasted or hand-edited file never inflates the URL. Throws
// when the text is not JSON.
export async function buildDeckLink(jsonText: string, loc?: DeckLinkLocation): Promise<DeckLink> {
  const value = await encodeInlineBank(JSON.stringify(JSON.parse(jsonText)))
  const url = `${deckLinkBase(loc)}?${BANK_PARAM}=${value}`
  return { url, length: url.length, long: url.length > LINK_WARN_LENGTH }
}

// Link for a shipped quiz: just the file name, resolved against the app's own
// public folder, so it stays short (no compression, no fetch). Null when the
// file is not a shipped quiz.
export function shippedDeckLink(file: string, loc?: DeckLinkLocation): DeckLink | null {
  if (!customQuizzes.some((quiz) => quiz.file === file)) return null
  const url = `${deckLinkBase(loc)}?${BANK_PARAM}=${encodeURIComponent(file)}`
  return { url, length: url.length, long: url.length > LINK_WARN_LENGTH }
}

// Copies text to the clipboard. Resolves false when the browser refuses
// (insecure context, permission), so the caller can show a fallback message.
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}
