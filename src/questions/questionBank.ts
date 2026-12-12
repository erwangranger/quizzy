import type { Category, Difficulty, Lang, Question } from './schema'
import { CATEGORIES, validateQuestion } from './schema'

export interface DrawOptions {
  lang: Lang
  categories: Category[]
  count: number
  difficulty?: Difficulty
}

// Custom banks arriving via ?bank= URLs merge into the play pool here: same
// draw, recency and 5-way shuffle as the bundled banks.
import { getCustomBank } from '../customBank'

// Question bank built at compile time from questions/*.json via Vite glob
// import. Only reviewed questions make it into the build, so unreviewed
// generated questions can live in the repo without shipping to players.
const modules = import.meta.glob('/questions/*.json', { eager: true }) as Record<string, { default: unknown[] }>

// Recent news stops being recent: news questions whose as_of is older than
// this many months are left out of play. Override with VITE_NEWS_MAX_AGE_MONTHS.
const NEWS_MAX_AGE_MONTHS = Number(import.meta.env.VITE_NEWS_MAX_AGE_MONTHS) || 18

export function isStale(q: Question, now: Date = new Date(), maxAgeMonths = NEWS_MAX_AGE_MONTHS): boolean {
  if (q.category !== 'recent-news' || !q.as_of) return false
  const cutoff = new Date(now)
  cutoff.setMonth(cutoff.getMonth() - maxAgeMonths)
  return q.as_of < cutoff.toISOString().slice(0, 10)
}

export function loadAllQuestions(): Question[] {
  const valid: Question[] = []
  for (const [path, mod] of Object.entries(modules)) {
    const file = path.split('/').pop() ?? path
    for (const item of mod.default) {
      const issues = validateQuestion(item)
      if (issues.length > 0) {
        console.warn(`questions/${file}: dropping invalid question [${issues[0].id}]: ${issues[0].message}`)
        continue
      }
      const q = item as Question
      if (q.reviewed && !isStale(q)) valid.push(q)
    }
  }
  return [...valid, ...getCustomBank()]
}

const SEEN_KEY = 'quizzy.seen-question-ids'
const EVICTED_KEY = 'quizzy.evicted-question-ids'
// Size of the recently-seen window kept in localStorage. Drawing more than
// this many questions forgets the oldest seen ids (quota tradeoff), so the
// limit must stay above the largest shipped pool (527 fr questions) with
// headroom for growth: a window smaller than the pool silently recycles
// questions the player has answered, without the pool-reset signal.
export const SEEN_LIMIT = 1000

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

function saveSeenIds(ids: string[]): void {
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

export interface DrawResult {
  questions: Question[]
  poolReset: boolean
}

// Draws `count` random questions without repeats within a game, preferring
// questions not seen recently. Takes every unseen question first, then fills
// the remainder with the least-recently-seen repeats; reports poolReset when
// the draw includes previously-seen questions.
export function drawQuestions({ lang, categories, count, difficulty }: DrawOptions): DrawResult {
  const pool = loadAllQuestions().filter(
    (q) =>
      q.lang === lang &&
      (categories.length === 0 || categories.includes(q.category)) &&
      (difficulty === undefined || q.difficulty === difficulty),
  )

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
