// Custom question banks arrive via the ?bank= URL parameter, in three forms:
//   ?bank=https://host/bank.json  remote bank (host must send CORS headers)
//   ?bank=sample-bank.json        relative path (GitHub Pages subpath, Capacitor);
//                                 also what share links of shipped quizzes use
//   ?bank=<base64url JSON>        inline bank (works from any host)
//   ?bank=z.<base64url deflate>   inline bank, deflate-compressed (share links)
// A custom bank is forced to category "custom" on load, so bank authors never
// set categories. Metadata is lenient (see normalizeCustomQuestion): missing
// lang, difficulty, source_url and as_of are filled with defaults. Everything
// that makes a question playable — exactly 4 incorrect answers, unique ids,
// explanation rules — is strict: invalid items are dropped and logged, never
// shipped half-broken.
import { shallowRef } from 'vue'
import type { Lang, Question } from './questions/schema'
import { validateQuestion, type ValidationIssue } from './questions/schema'
// The bundled pool's id/text index, for the cross-pool uniqueness gate (#44):
// a bank item colliding with a bundled question is dropped with an error line.
import { bundledPoolIndexLoaded, poolCollision, type PoolIndex } from './questions/bundled'

export const BANK_PARAM = 'bank'
const INLINE_SOURCE = 'inline bank'
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/
const BANK_URL = /^https?:\/\//i
// A relative ?bank= value may only name a .json file inside the app's own
// public folder: plain path segments, no leading slash (that would be absolute
// or protocol-relative: //host/x.json), no "." or ".." segments, no scheme,
// no backslash. Anything else is refused before any fetch happens.
const SAFE_RELATIVE_BANK = /^[A-Za-z0-9_-][A-Za-z0-9._-]*(\/[A-Za-z0-9_-][A-Za-z0-9._-]*)*\.json$/i
export function isSafeRelativeBankPath(value: string): boolean {
  return SAFE_RELATIVE_BANK.test(stripQueryAndHash(value)) && !stripQueryAndHash(value).includes('..')
}
// The ?bank= value is player-supplied, so any shared link can point at a
// broken or hostile host: the fetch gives up after a short timeout (a stalled
// connection must surface through the existing "bank fetch failed" path, not
// leave a blank page before mount), and the body is streamed with a hard byte
// cap so a huge payload is rejected instead of buffered in full.
export const BANK_FETCH_TIMEOUT_MS = 10_000
export const BANK_MAX_BYTES = 5 * 1024 * 1024 // 5 MB, far above any real bank
// The loaded custom bank (empty until setCustomBank runs at bootstrap).
// questionBank merges it into the play pool; an empty bank means a normal game.
let bank: Question[] = []
// Display name of the loaded bank (file/URL basename), shown on the Starter's
// custom chip ("Custom: demo-bank"); null for inline banks and normal games.
let bankName: string | null = null

export function setCustomBank(questions: Question[], name: string | null = null): void {
  bank = questions
  bankName = questions.length > 0 ? name : null
}

export function customBankName(): string | null {
  return bankName
}

export function getCustomBank(): Question[] {
  return bank
}

export interface CustomBankResult {
  questions: Question[]
  errors: string[]
  source: string
  // null for pasted decks (no filename): the category chip reads plain
  // "Custom", matching inline ?bank= decks
  name: string | null
  // True for a ?bank= http(s) URL: its host is not the app's own, so the deck
  // is gated (see gateForBank). Relative and inline decks are false.
  remote: boolean
}

// Host of an http(s) URL, or null when it does not parse. Shown in the remote
// deck gate and beside each Source link of a custom-deck question.
export function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname || null
  } catch {
    return null
  }
}

// The blocking gate in front of a remote deck (t_fcf9a351): an 'ack' gate names
// the host the deck came from until the player plays it; an 'error' gate shows
// why a remote deck failed, and offers only a way out, never a game. Session
// state: a reload shows the gate again.
export type BankGate = { kind: 'ack'; host: string } | { kind: 'error'; source: string; errors: string[] }

export const bankGate = shallowRef<BankGate | null>(null)

export function acknowledgeBankGate(): void {
  bankGate.value = null
}

// The gate a loaded result calls for, or null when the deck needs none (no
// ?bank=, or a relative or inline deck). A remote deck with no playable
// questions gets an error gate even when no error line was recorded, so a
// failure is never silent.
export function gateForBank(result: CustomBankResult | null): BankGate | null {
  if (!result) return null
  // A broken inline link (damaged, truncated, nothing playable) must say so
  // instead of silently opening a normal game; a good inline deck needs no gate.
  if (!result.remote) {
    return result.source === INLINE_SOURCE && result.questions.length === 0
      ? {
          kind: 'error',
          source: result.source,
          errors: result.errors.length > 0 ? result.errors : ['deck has no playable questions'],
        }
      : null
  }
  if (result.questions.length > 0) {
    const host = hostOf(result.source)
    return host ? { kind: 'ack', host } : { kind: 'error', source: result.source, errors: ['not a valid bank URL'] }
  }
  const errors = result.errors.length > 0 ? result.errors : ['deck has no playable questions']
  return { kind: 'error', source: result.source, errors }
}

// Label under the "custom" category: the bank's file or URL basename,
// extension stripped; inline banks carry no filename. Query and hash are not
// part of the name: demo-bank.json?v=2 labels as demo-bank (and must route as
// a file below, not fall into the inline-base64 branch).
function stripQueryAndHash(value: string): string {
  return value.split('#', 1)[0].split('?', 1)[0]
}

export function bankLabel(source: string): string {
  const bare = stripQueryAndHash(source)
  if (/^https?:\/\//i.test(source) || /\.json$/i.test(bare)) {
    const file = bare.split('/').pop() ?? bare
    return file.replace(/\.json$/i, '')
  }
  return 'inline'
}

// Reads the ?bank= parameter from an href, or null when there is none.
export function readBankParam(href: string = window.location.href): string | null {
  try {
    return new URL(href).searchParams.get(BANK_PARAM)
  } catch {
    return null
  }
}

// Prefix of a deflate-compressed inline bank. "." is not a base64url character,
// so it can never collide with a plain inline value (old links keep working).
export const COMPRESSED_PREFIX = 'z.'

function base64urlToBytes(value: string): Uint8Array {
  const b64 = value.replace(/-/g, '+').replace(/_/g, '/')
  const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4)
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0))
}

function bytesToBase64url(bytes: Uint8Array): string {
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

// Runs bytes through a (De)CompressionStream. The output is capped at maxBytes
// while streaming, so a tiny hostile link cannot inflate into memory.
async function pipeThrough(bytes: Uint8Array, stream: CompressionStream | DecompressionStream, maxBytes: number) {
  const writer = stream.writable.getWriter()
  writer.write(bytes as Uint8Array<ArrayBuffer>).catch(() => {})
  writer.close().catch(() => {})
  const reader = stream.readable.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > maxBytes) {
      reader.cancel().catch(() => {})
      throw new Error(`payload exceeds the ${maxBytes}-byte limit`)
    }
    chunks.push(value)
  }
  const out = new Uint8Array(total)
  let at = 0
  for (const c of chunks) {
    out.set(c, at)
    at += c.byteLength
  }
  return out
}

// Encodes deck JSON text as a ?bank= value: deflate-compressed ("z." prefix)
// when the runtime has CompressionStream, plain base64url otherwise. Both
// decode through decodeInlineBank.
export async function encodeInlineBank(json: string): Promise<string> {
  const raw = new TextEncoder().encode(json)
  if (typeof CompressionStream === 'undefined') return bytesToBase64url(raw)
  const packed = await pipeThrough(raw, new CompressionStream('deflate-raw'), BANK_MAX_BYTES)
  return COMPRESSED_PREFIX + bytesToBase64url(packed)
}

// ?bank= inline value → UTF-8 text. Throws when the value is not valid base64,
// not valid compressed data, or inflates past the byte cap.
export async function decodeInlineBank(value: string): Promise<string> {
  if (value.startsWith(COMPRESSED_PREFIX)) {
    if (typeof DecompressionStream === 'undefined') throw new Error('this browser cannot read compressed links')
    const bytes = base64urlToBytes(value.slice(COMPRESSED_PREFIX.length))
    return new TextDecoder('utf-8', { fatal: true }).decode(
      await pipeThrough(bytes, new DecompressionStream('deflate-raw'), BANK_MAX_BYTES),
    )
  }
  return new TextDecoder().decode(base64urlToBytes(value))
}

// Normalizes one custom-bank question. Missing or invalid metadata falls back
// to defaults (lang en, difficulty 2, no source/as_of); `category` is forced
// to "custom" and `reviewed` to true. Returns the play-ready Question, or the
// issues that make it unusable.
export function normalizeCustomQuestion(
  input: unknown,
  allocateId: () => string,
): { q?: Question; issues: ValidationIssue[] } {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return { issues: [{ id: '(unknown)', field: 'question', message: 'must be an object' }] }
  }
  const raw = { ...(input as Record<string, unknown>) }
  const authorId = typeof raw.id === 'string' && raw.id.trim().length > 0 ? raw.id.trim() : null
  raw.id = authorId ?? allocateId()
  raw.category = 'custom'
  raw.reviewed = true
  if (raw.lang !== 'en' && raw.lang !== 'fr') raw.lang = 'en'
  if (raw.origin !== 'human' && raw.origin !== 'claude') raw.origin = 'human'
  if (raw.difficulty !== 1 && raw.difficulty !== 2 && raw.difficulty !== 3) raw.difficulty = 2
  if (typeof raw.source_url !== 'string' || !/^https?:\/\//.test(raw.source_url)) raw.source_url = null
  if (typeof raw.as_of !== 'string' || !ISO_DATE.test(raw.as_of)) raw.as_of = null
  // explanation is shown at the reveal; missing or blank becomes empty, not a
  // dropped question — a bank without explanations stays playable.
  if (typeof raw.explanation !== 'string' || raw.explanation.trim().length === 0) raw.explanation = ''
  const issues = validateQuestion(raw)
  return issues.length > 0 ? { issues } : { q: raw as unknown as Question, issues: [] }
}

// Normalizes a whole custom bank: lenient per-question metadata, strict
// playability. Duplicate ids (author-supplied or colliding with allocated
// bank-NNNN ids) and duplicate question text are dropped with an error each.
// When a bundled-pool index is passed, items whose id or normalized text
// already exists in the bundled pool are dropped with an error line too (#44):
// a bank question must never yield a second pool entry for one bundled
// question, where drawQuestions could return both in one draw.
export function normalizeCustomBank(input: unknown, pool?: PoolIndex): { questions: Question[]; errors: string[] } {
  if (!Array.isArray(input)) {
    return { questions: [], errors: ['bank must be an array of question objects'] }
  }
  const questions: Question[] = []
  const errors: string[] = []
  const seenIds = new Set<string>()
  const seenTexts = new Set<string>()
  let next = 1
  const allocateId = () => {
    while (seenIds.has(`bank-${String(next).padStart(4, '0')}`)) next++
    const id = `bank-${String(next).padStart(4, '0')}`
    next++
    return id
  }
  for (const [index, item] of input.entries()) {
    const normalized = normalizeCustomQuestion(item, allocateId)
    if (!normalized.q) {
      const detail = normalized.issues.map((issue) => `${issue.field} ${issue.message}`).join('; ')
      errors.push(`question ${index}: ${detail}`)
      continue
    }
    const q = normalized.q
    const clash = pool ? poolCollision(q, pool) : null
    if (clash === 'id') {
      errors.push(`question ${index} [${q.id}]: duplicate id (already in the bundled pool)`)
      continue
    }
    if (clash === 'text') {
      errors.push(`question ${index} [${q.id}]: duplicate question text (already in the bundled pool)`)
      continue
    }
    if (seenIds.has(q.id)) {
      errors.push(`question ${index} [${q.id}]: duplicate id`)
      continue
    }
    const text = q.question.trim().toLowerCase()
    if (seenTexts.has(text)) {
      errors.push(`question ${index} [${q.id}]: duplicate question text`)
      continue
    }
    seenIds.add(q.id)
    seenTexts.add(text)
    questions.push(q)
  }
  return { questions, errors }
}

// Loads a deck from raw JSON text (the Starter's paste box and file picker).
// Same contract as loadCustomBankParam minus the fetching: JSON parse and
// normalization failures come back as errors, never thrown — an invalid deck
// must never blank the Starter. Pasted decks carry no filename, so their
// category label reads plain "Custom"; uploaded ones are named after the file.
export async function loadCustomBankText(text: string, name: string | null = null): Promise<CustomBankResult> {
  const source = name ?? 'pasted deck'
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch (e) {
    return {
      questions: [],
      errors: [`deck is not valid JSON: ${(e as Error).message}`],
      source,
      name: name ? bankLabel(name) : null,
      remote: false,
    }
  }
  const normalized = normalizeCustomBank(data, await bundledPoolIndexLoaded())
  return { ...normalized, source, name: name ? bankLabel(name) : null, remote: false }
}

// Streams the response body as text, bailing out once more than maxBytes have
// been received. res.json()/res.text() would buffer a hostile payload in full
// before anyone could look at its size; reading incrementally keeps the cap
// enforceable during the transfer.
async function readBodyWithCap(res: Response, maxBytes: number): Promise<string> {
  const reader = res.body?.getReader()
  if (!reader) {
    // No streaming body (older runtimes): one read, checked afterwards.
    const text = await res.text()
    if (text.length > maxBytes) throw new Error(`bank body exceeds the ${maxBytes}-byte limit`)
    return text
  }
  const decoder = new TextDecoder()
  let text = ''
  let received = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    received += value.byteLength
    if (received > maxBytes) {
      reader.cancel().catch(() => {})
      throw new Error(`bank body exceeds the ${maxBytes}-byte limit`)
    }
    text += decoder.decode(value, { stream: true })
  }
  return text + decoder.decode()
}

// Fetches a bank URL with a hard timeout and a byte cap. Throws with a short
// human-readable message; loadCustomBankParam wraps everything into the
// existing "bank fetch failed" error path, so the app mounts without the bank.
async function fetchBankJson(url: string): Promise<unknown> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), BANK_FETCH_TIMEOUT_MS)
  try {
    const res = await fetch(url, { signal: controller.signal })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const declared = Number(res.headers.get('content-length') ?? '')
    if (Number.isFinite(declared) && declared > BANK_MAX_BYTES) {
      throw new Error(`bank body exceeds the ${BANK_MAX_BYTES}-byte limit (Content-Length ${declared})`)
    }
    return JSON.parse(await readBodyWithCap(res, BANK_MAX_BYTES))
  } catch (e) {
    if (controller.signal.aborted) {
      throw new Error(`timed out after ${BANK_FETCH_TIMEOUT_MS / 1000}s`, { cause: e })
    }
    throw e
  } finally {
    clearTimeout(timer)
  }
}

// Loads the bank named by the ?bank= parameter: fetches remote/relative banks,
// decodes inline ones, normalizes the result. Returns null when the URL has no
// ?bank= parameter (a normal game). Fetch and JSON failures come back as
// errors — a broken bank URL must never throw in the app's face.
export async function loadCustomBankParam(href: string = window.location.href): Promise<CustomBankResult | null> {
  const param = readBankParam(href)
  if (param === null || param.trim() === '') return null
  const value = param.trim()
  let data: unknown
  let source: string
  let remote = false
  const fail = (errors: string[]): CustomBankResult => ({
    questions: [],
    errors,
    source,
    name: bankLabel(source),
    remote,
  })
  if (BANK_URL.test(value)) {
    source = value
    remote = true
    if (hostOf(value) === null) return fail([`not a valid bank URL: ${value}`])
    try {
      data = await fetchBankJson(value)
    } catch (e) {
      return fail([`bank fetch failed: ${(e as Error).message}`])
    }
  } else if (/\.json$/i.test(stripQueryAndHash(value))) {
    source = value
    if (!isSafeRelativeBankPath(value)) {
      return fail(["bank path not allowed: use a file name from the app's public folder, or a full https:// URL"])
    }
    try {
      data = await fetchBankJson(value)
    } catch (e) {
      return fail([`bank fetch failed: ${(e as Error).message}`])
    }
  } else {
    source = INLINE_SOURCE
    try {
      data = JSON.parse(await decodeInlineBank(value))
    } catch {
      return fail(['inline bank is not valid base64url JSON (the link is damaged or incomplete)'])
    }
  }
  const normalized = normalizeCustomBank(data, await bundledPoolIndexLoaded())
  return { ...normalized, source, name: bankLabel(source), remote }
}

// Preset setup for a loaded custom bank: the bank's language, the custom
// category selected, and a default count that fits what is actually drawable.
// The count only covers questions matching the preset language: a mixed bank
// presets the first question's language, and a chip that promises 10 must
// never draw fewer.
export const presetSetup = (questions: Question[]): { lang: Lang; categories: ['custom']; count: number } => {
  const lang = questions[0]?.lang ?? 'en'
  const drawable = questions.filter((q) => q.lang === lang).length
  return { lang, categories: ['custom'], count: Math.min(10, drawable) }
}
