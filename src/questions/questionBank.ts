import type { Category, Difficulty, Lang, Question } from './schema'
import { CATEGORIES } from './schema'

export interface DrawOptions {
  lang: Lang
  categories: Category[]
  count: number
  difficulty?: Difficulty
}

// Custom banks arriving via ?bank= URLs merge into the play pool here: same
// draw, recency and 5-way shuffle as the bundled banks.
import { getCustomBank } from '../customBank'
// The bundled banks live in their own module so the custom-bank loader can
// check its items against them without an import cycle (#44).
import { bundledPoolIndex, bundledQuestions, poolCollision } from './bundled'

export { isStale } from './bundled'

export function loadAllQuestions(): Question[] {
  const bundled = bundledQuestions()
  // Last gate of the cross-pool uniqueness invariant (#44): even a bank
  // registered directly through setCustomBank cannot put a second pool entry
  // (same id or normalized text) next to a bundled question, where
  // drawQuestions could return both in one draw.
  const pool = bundledPoolIndex(bundled)
  const custom = getCustomBank().filter((q) => {
    const clash = poolCollision(q, pool)
    if (clash === null) return true
    console.warn(
      `custom bank: dropping [${q.id}]: duplicate ${clash === 'id' ? 'id' : 'question text'} (already in the bundled pool)`,
    )
    return false
  })
  return [...bundled, ...custom]
}

const SEEN_KEY = 'quizzy.seen-question-ids'
const EVICTED_KEY = 'quizzy.evicted-question-ids'
// Size of the recently-seen window kept in localStorage. Drawing more than
// this many questions forgets the oldest seen ids (quota tradeoff). The
// invariant: SEEN_LIMIT must stay above the largest shipped per-language
// play pool, so a full pass through any one language's bank never evicts
// and repeats only begin after a genuine pool reset. The pool grows with
// every batch, so no size belongs here: questionBank.test.ts measures the
// shipped banks and fails the suite when a batch outgrows this limit.
// 1600 gives headroom above the 1030-per-language GK target plus the other
// shipped banks (~1100 en / ~1050 fr projected peak).
export const SEEN_LIMIT = 1600

// Returns the list of recently seen question IDs from localStorage, wrapped
// so the game still works when storage is unavailable (private mode, quota).
function getSeenIds(): string[] {
  try {
    const raw = window.localStorage.getItem(SEEN_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : []
  } catch {
    return []
  }
}

// Ids evicted from the seen window, in eviction order (oldest first). They
// remember "was seen before" one extra window: when such an id is drawn again
// it flags poolReset, so even a custom bank larger than SEEN_LIMIT keeps the
// documented repeat warning instead of recycling questions silently.
function getEvictedIds(): string[] {
  try {
    const raw = window.localStorage.getItem(EVICTED_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : []
  } catch {
    return []
  }
}

// Dedupe keeping the LAST occurrence of each id: the seen list is ordered
// oldest-first, and a repeat draw re-appends ids that are already in it, so
// the position that must survive is the re-append (the id's current
// recency), not its original older slot (#139).
function dedupeKeepLast(ids: string[]): string[] {
  const lastAt = new Map<string, number>()
  for (let i = 0; i < ids.length; i++) lastAt.set(ids[i], i)
  return ids.filter((id, i) => lastAt.get(id) === i)
}

function saveSeenIds(allIds: string[]): void {
  // A repeat draw (the not-enough-fresh branch in drawQuestions) re-appends
  // ids that are already in the seen list. Without a dedupe the SEEN_LIMIT
  // window fills with copies of the same ids, genuine history evicts early
  // and the anti-repeat window silently shrinks. Same pattern as the
  // evicted merge below, which keeps the first occurrence because eviction
  // order is append-only.
  const ids = dedupeKeepLast(allIds)
  const kept = ids.slice(-SEEN_LIMIT)
  try {
    window.localStorage.setItem(SEEN_KEY, JSON.stringify(kept))
  } catch {
    // storage unavailable: seen tracking simply won't persist
    return
  }
  const overflow = ids.slice(0, Math.max(0, ids.length - SEEN_LIMIT))
  if (overflow.length === 0) return
  // Overflow moves to the evicted window (FIFO-capped at SEEN_LIMIT too).
  // Ids that re-entered the seen window since (a repeat that was drawn
  // again) drop out of it: they are inside the window once more.
  const keptSet = new Set(kept)
  const merged: string[] = []
  const dedupe = new Set<string>()
  for (const id of [...getEvictedIds().filter((old) => !keptSet.has(old)), ...overflow]) {
    if (!dedupe.has(id)) {
      dedupe.add(id)
      merged.push(id)
    }
  }
  try {
    window.localStorage.setItem(EVICTED_KEY, JSON.stringify(merged.slice(-SEEN_LIMIT)))
  } catch {
    // eviction memory is best-effort: the game works without it
  }
}

export function resetSeenQuestions(): void {
  try {
    window.localStorage.removeItem(SEEN_KEY)
    window.localStorage.removeItem(EVICTED_KEY)
  } catch {
    // ignore
  }
}

export function getCategories(lang: Lang): Category[] {
  const categories = new Set<Category>()
  for (const q of loadAllQuestions()) {
    if (q.lang === lang) categories.add(q.category)
  }
  return CATEGORIES.filter((c) => categories.has(c))
}

// Playable question count per category for one language, under the same
// filter drawQuestions applies (lang + optional difficulty), so a Starter
// chip can state exactly how many questions that category can supply for
// the round being set up. Counts derive from loadAllQuestions() (bundled
// pool plus the registered custom bank); reactivity is the caller's job,
// since the custom bank is invisible to pinia (the Starter recomputes on
// the store's bankEpoch nudge, the same trick the categories getter uses).
export function categoryCounts(
  lang: Lang,
  difficulty?: Difficulty,
): Partial<Record<Category, number>> {
  const counts: Partial<Record<Category, number>> = {}
  for (const q of loadAllQuestions()) {
    if (q.lang !== lang) continue
    if (difficulty !== undefined && q.difficulty !== difficulty) continue
    counts[q.category] = (counts[q.category] ?? 0) + 1
  }
  return counts
}

export interface DrawResult {
  questions: Question[]
  poolReset: boolean
}

// The pool a draw runs over: lang, optional category list (empty = all), and
// optional difficulty. Shared by drawQuestions and countDrawable so the
// preview can never disagree with the draw.
function poolFor(lang: Lang, categories: Category[], difficulty?: Difficulty): Question[] {
  return loadAllQuestions().filter(
    (q) =>
      q.lang === lang &&
      (categories.length === 0 || categories.includes(q.category)) &&
      (difficulty === undefined || q.difficulty === difficulty),
  )
}

// Pure preview of drawQuestions: how many questions the setup can supply.
// Mirrors startGame's category sanitization (categories the pool cannot
// supply are dropped before the filter), but writes nothing: no seen-pool or
// poolReset state is touched, so it is safe to call from a getter.
export function countDrawable({
  lang,
  categories,
  difficulty,
}: Omit<DrawOptions, 'count'>): number {
  const available = new Set(getCategories(lang))
  const usable = categories.filter((c) => available.has(c))
  return poolFor(lang, usable, difficulty).length
}

// Draws `count` random questions without repeats within a game, preferring
// questions not seen recently. Takes every unseen question first, then fills
// the remainder with the least-recently-seen repeats; reports poolReset when
// the draw includes previously-seen questions.
export function drawQuestions({ lang, categories, count, difficulty }: DrawOptions): DrawResult {
  const pool = poolFor(lang, categories, difficulty)

  const seenIds = getSeenIds()
  const seen = new Set(seenIds)
  const evicted = new Set(getEvictedIds())
  const unseen = pool.filter((q) => !seen.has(q.id))

  let picked: Question[]
  let poolReset = false
  if (unseen.length >= count) {
    picked = shuffle(unseen).slice(0, count)
  } else {
    // Not enough fresh questions: take all fresh ones, then refill with the
    // least-recently-seen repeats (front of the seen list is the oldest).
    const fresh = shuffle(unseen)
    const pickedIds = new Set(fresh.map((q) => q.id))
    const repeats: Question[] = []
    for (const id of seenIds) {
      if (pickedIds.has(id)) continue
      const q = pool.find((c) => c.id === id)
      if (q) {
        repeats.push(q)
        pickedIds.add(id)
      }
    }
    picked = [...fresh, ...repeats].slice(0, count)
    poolReset = picked.some((q) => seen.has(q.id))
  }
  // An id evicted from the seen window came back around: the player has
  // answered it before, so flag the reset even though the draw looks fresh.
  if (!poolReset && picked.some((q) => evicted.has(q.id))) poolReset = true

  saveSeenIds([...seenIds, ...picked.map((q) => q.id)])

  return { questions: picked, poolReset }
}

// Draws ONE tie-break question from outside an ongoing game: same pool
// filters as drawQuestions (lang, categories, difficulty), but never a
// question the game already played (excludeIds), and never one currently in
// the seen window when anything fresh remains, so the tie-break feels new.
// The drawn id is recorded as seen like any other draw. Returns null when
// the filtered pool has nothing left to draw (e.g. a tiny custom bank fully
// played): the caller then keeps the shared-rank display.
export function drawTieBreakQuestion({
  lang,
  categories,
  difficulty,
  excludeIds,
}: {
  lang: Lang
  categories: Category[]
  difficulty?: Difficulty
  excludeIds: string[]
}): Question | null {
  const exclude = new Set(excludeIds)
  const pool = loadAllQuestions().filter(
    (q) =>
      q.lang === lang &&
      !exclude.has(q.id) &&
      (categories.length === 0 || categories.includes(q.category)) &&
      (difficulty === undefined || q.difficulty === difficulty),
  )
  if (pool.length === 0) return null
  const seen = new Set(getSeenIds())
  const fresh = pool.filter((q) => !seen.has(q.id))
  const picked = shuffle(fresh.length > 0 ? fresh : pool)[0]
  saveSeenIds([...getSeenIds(), picked.id])
  return picked
}

// Fisher-Yates shuffle (same helper the store used upstream)
function shuffle<T>(items: T[]): T[] {
  const arr = [...items]
  let i = arr.length
  let temp: T
  let rand: number
  while (0 !== i) {
    rand = Math.floor(Math.random() * i)
    i -= 1
    temp = arr[i]
    arr[i] = arr[rand]
    arr[rand] = temp
  }
  return arr
}
