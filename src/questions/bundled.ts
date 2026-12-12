import type { Question } from './schema'
import { validateQuestion } from './schema'

// Question bank built at compile time from questions/*.json via Vite glob
// import. Only reviewed questions make it into the build, so unreviewed
// generated questions can live in the repo without shipping to players.
// The pool lives in its own module so both consumers can import it without a
// cycle: questionBank merges it into the play pool, and the custom-bank
// loader (customBank.ts) drops bank items colliding with it (#44).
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

// The reviewed, in-date bundled pool: exactly what the play pool shipped
// before custom banks existed.
export function bundledQuestions(): Question[] {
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
  return valid
}

// Ids and normalized texts of the bundled pool, for the cross-pool uniqueness
// invariant (#44): a custom-bank item sharing either must not join the play
// pool, or drawQuestions could return the same question twice in one draw.
export interface PoolIndex {
  ids: Set<string>
  texts: Set<string>
}

export function bundledPoolIndex(pool: Question[] = bundledQuestions()): PoolIndex {
  return {
    ids: new Set(pool.map((q) => q.id)),
    texts: new Set(pool.map((q) => q.question.trim().toLowerCase())),
  }
}

// What q collides on within the given pool index, or null when it is clean.
// Texts compare normalized the same way the within-one-bank dedupe does.
export function poolCollision(q: Question, index: PoolIndex): 'id' | 'text' | null {
  if (index.ids.has(q.id)) return 'id'
  if (index.texts.has(q.question.trim().toLowerCase())) return 'text'
  return null
}
