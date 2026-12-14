import type { Lang, Question } from './schema'
import { validateQuestion } from './schema'

// Question banks are shipped as hashed JSON assets (Vite `?url`), not as JS
// modules. Each bank is fetched by language on demand (loadBundledBank) and
// parsed with JSON.parse, so the bank data stays out of the main JS chunk
// that every visit parses. The service worker precaches every bank file
// (workbox globPatterns include json), so offline play keeps both languages.
// Only reviewed questions make it into the build, so unreviewed generated
// questions can live in the repo without shipping to players.
// The pool lives in its own module so both consumers can import it without a
// cycle: questionBank merges it into the play pool, and the custom-bank
// loader (customBank.ts) drops bank items colliding with it (#44).
const bankUrls = import.meta.glob('/questions/*.json', { query: '?url', import: 'default', eager: true }) as Record<
  string,
  string
>

// The language each shipped bank file holds. Loading is per language, so this
// table decides what a language switch fetches. questions.test.ts fails when a
// file in questions/ is missing here, and when an item's lang disagrees with
// the file that holds it.
export const BANK_LANG: Record<string, Lang> = {
  'general-knowledge_en.json': 'en',
  'general-knowledge_fr.json': 'fr',
  'recent-news.json': 'en',
  'fr-recent-news.json': 'fr',
  'course-materials_fr.json': 'fr',
}

// Raw items of each fetched bank file, keyed by its glob path. Validation runs
// when the derived views are built, so an invalid item is dropped and logged
// exactly as before.
const loadedFiles = new Map<string, unknown[]>()
// One in-flight load per language: concurrent callers share it. A failed load
// clears its entry, so the next call retries.
const inFlight = new Map<Lang, Promise<void>>()

function fileOf(path: string): string {
  return path.split('/').pop() ?? path
}

function pathsFor(lang: Lang): string[] {
  return Object.keys(bankUrls)
    .filter((path) => BANK_LANG[fileOf(path)] === lang)
    .sort()
}

// True once every bank file for the language is in memory.
export function isBundledBankLoaded(lang: Lang): boolean {
  return pathsFor(lang).every((path) => loadedFiles.has(path))
}

async function fetchBankFile(path: string): Promise<void> {
  if (loadedFiles.has(path)) return
  const res = await fetch(bankUrls[path])
  if (!res.ok) throw new Error(`question bank ${fileOf(path)} failed to load (HTTP ${res.status})`)
  const data: unknown = await res.json()
  if (!Array.isArray(data)) throw new Error(`question bank ${fileOf(path)} is not an array`)
  loadedFiles.set(path, data)
}

// Loads every bank file of one language. Resolves once they are all in memory;
// rejects with the first failure, leaving the language unloaded so a retry
// fetches again.
export function loadBundledBank(lang: Lang): Promise<void> {
  if (isBundledBankLoaded(lang)) return Promise.resolve()
  const pending = inFlight.get(lang)
  if (pending) return pending
  const load = Promise.all(pathsFor(lang).map(fetchBankFile))
    .then(() => {
      invalidateViews()
    })
    .finally(() => {
      inFlight.delete(lang)
    })
  inFlight.set(lang, load)
  return load
}

export function loadAllBundledBanks(): Promise<void> {
  return Promise.all((['en', 'fr'] as Lang[]).map(loadBundledBank)).then(() => undefined)
}

// Loaded files in path order: the derived pool keeps one order regardless of
// which language arrived first.
function loadedEntries(): [string, unknown[]][] {
  return [...loadedFiles.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
}

// Drops every memoized view: a newly loaded bank changes what they hold.
function invalidateViews(): void {
  cachedPool = null
  cachedIndex = null
  cachedRawPool = null
  cachedHorizons = null
}

// Recent news stops being recent: news questions whose as_of is older than
// this many months are left out of play. Override with VITE_NEWS_MAX_AGE_MONTHS.
const NEWS_MAX_AGE_MONTHS = Number(import.meta.env.VITE_NEWS_MAX_AGE_MONTHS) || 18

export function isStale(q: Question, now: Date = new Date(), maxAgeMonths = NEWS_MAX_AGE_MONTHS): boolean {
  if (q.category !== 'recent-news' || !q.as_of) return false
  const cutoff = new Date(now)
  cutoff.setMonth(cutoff.getMonth() - maxAgeMonths)
  return q.as_of < cutoff.toISOString().slice(0, 10)
}

// Ids and normalized texts of the bundled pool, for the cross-pool uniqueness
// invariant (#44): a custom-bank item sharing either must not join the play
// pool, or drawQuestions could return the same question twice in one draw.
export interface PoolIndex {
  ids: Set<string>
  texts: Set<string>
}

// Memoized views of the bundled pool (#135): the import.meta.glob input is
// static at runtime, so the validated pool is identical for the lifetime of
// the page. Without the cache every loadAllQuestions() call — the reactive
// categories getter, categoryCounts on every Starter chip re-render, every
// draw — re-validated the whole bank, work that grows with every campaign
// batch. Staleness evaluates once per page load, the right granularity: the
// pool is the reviewed, in-date set as of when the app loaded, and the
// 18-month cutoff cannot move enough mid-session to change what ships.
let cachedPool: Question[] | null = null
let cachedIndex: PoolIndex | null = null

// The reviewed, in-date bundled pool: exactly what the play pool shipped
// before custom banks existed.
export function bundledQuestions(): Question[] {
  if (cachedPool) return cachedPool
  const valid: Question[] = []
  for (const [path, items] of loadedEntries()) {
    const file = path.split('/').pop() ?? path
    for (const item of items) {
      const issues = validateQuestion(item)
      if (issues.length > 0) {
        console.warn(`questions/${file}: dropping invalid question [${issues[0].id}]: ${issues[0].message}`)
        continue
      }
      const q = item as Question
      if (q.reviewed && !isStale(q)) valid.push(q)
    }
  }
  cachedPool = valid
  return valid
}

export function bundledPoolIndex(pool: Question[] = bundledQuestions()): PoolIndex {
  // Same memo (#135): questionBank passes the memoized pool, so the index is
  // built once too. A caller-supplied different array (tests, ad-hoc pools)
  // builds fresh and never poisons the cache.
  if (pool !== cachedPool) return buildPoolIndex(pool)
  if (cachedIndex === null) cachedIndex = buildPoolIndex(pool)
  return cachedIndex
}

// The index for collision checks against every language. It loads any bank not
// yet in memory first, so a custom bank is never checked against a partial
// pool. If a bank fetch fails the index stays partial; the draw-time gate in
// loadAllQuestions still drops a colliding item, so the invariant holds.
export async function bundledPoolIndexLoaded(): Promise<PoolIndex> {
  try {
    await loadAllBundledBanks()
  } catch (e) {
    console.warn(`question banks not fully loaded: ${(e as Error).message}`)
  }
  return bundledPoolIndex()
}

function buildPoolIndex(pool: Question[]): PoolIndex {
  return {
    ids: new Set(pool.map((q) => q.id)),
    texts: new Set(pool.map((q) => q.question.trim().toLowerCase())),
  }
}

// Test isolation: clears the memos so the next call re-validates and rebuilds.
// Same discipline as resetBankCounts() and setCustomBank([]).
export function resetBundledPool(): void {
  cachedPool = null
  cachedIndex = null
  cachedRawPool = null
  cachedHorizons = null
}

// The news horizon (#148): the as_of of the newest shipped news question for
// one language, shown on the About meta line as "news through {date}". It is
// the news-coverage signal: a horizon that stops moving means the weekly
// pipeline has stalled, so it must be computed from the raw reviewed pool,
// NOT the staleness-filtered memoized play pool. An item that has aged past
// the 18-month cutoff still counts toward the horizon (it will drop out of
// play, but until fresher coverage replaces it the honest horizon is the old
// date); computed from the filtered pool instead, the horizon would freeze
// near the cutoff date and read as fresh coverage. Memoized per language
// like bundledQuestions(); a caller-supplied pool (tests, ad-hoc views) is
// computed fresh and never poisons the cache, the bundledPoolIndex() pattern.
let cachedRawPool: Question[] | null = null
let cachedHorizons: Partial<Record<Lang, string | null>> | null = null

// Reviewed bundled questions with no staleness filter: the raw module input
// every derived view (the in-date play pool, the news horizon) builds from.
function rawBundledPool(): Question[] {
  if (cachedRawPool) return cachedRawPool
  const valid: Question[] = []
  for (const [path, items] of loadedEntries()) {
    const file = path.split('/').pop() ?? path
    for (const item of items) {
      const issues = validateQuestion(item)
      if (issues.length > 0) {
        console.warn(`questions/${file}: dropping invalid question [${issues[0].id}]: ${issues[0].message}`)
        continue
      }
      const q = item as Question
      if (q.reviewed) valid.push(q)
    }
  }
  cachedRawPool = valid
  return valid
}

export function newsHorizon(lang: Lang, pool?: Question[]): string | null {
  if (pool !== undefined) return computeNewsHorizon(pool, lang)
  if (cachedHorizons && lang in cachedHorizons) return cachedHorizons[lang]!
  const horizon = computeNewsHorizon(rawBundledPool(), lang)
  if (!cachedHorizons) cachedHorizons = {}
  cachedHorizons[lang] = horizon
  return horizon
}

function computeNewsHorizon(pool: Question[], lang: Lang): string | null {
  let max: string | null = null
  for (const q of pool) {
    if (q.category === 'recent-news' && q.reviewed && q.lang === lang && q.as_of && (max === null || q.as_of > max)) {
      max = q.as_of
    }
  }
  return max
}

// What q collides on within the given pool index, or null when it is clean.
// Texts compare normalized the same way the within-one-bank dedupe does.
export function poolCollision(q: Question, index: PoolIndex): 'id' | 'text' | null {
  if (index.ids.has(q.id)) return 'id'
  if (index.texts.has(q.question.trim().toLowerCase())) return 'text'
  return null
}
