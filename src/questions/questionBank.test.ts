import { beforeEach, describe, expect, it } from 'vitest'
import { drawQuestions, drawTieBreakQuestion, getCategories, isStale, resetSeenQuestions, loadAllQuestions, SEEN_LIMIT } from './questionBank'
import { setCustomBank } from '../customBank'
import type { Lang, Question } from './schema'

// jsdom localStorage needs --localstorage-file; provide an in-memory mock so
// seen-question tracking is exercised deterministically. Assigned directly on
// the existing window: vi.stubGlobal('window', …) throws in the vmThreads
// pool (Cannot redefine property), which runs these tests too.
const store = new Map<string, string>()
const storageMock = {
  getItem: (key: string) => (store.has(key) ? store.get(key) : null),
  setItem: (key: string, value: string) => void store.set(key, value),
  removeItem: (key: string) => void store.delete(key),
  clear: () => void store.clear(),
}
Object.defineProperty(window, 'localStorage', {
  configurable: true,
  value: storageMock,
})

describe('questionBank', () => {
  beforeEach(() => {
    resetSeenQuestions()
  })

  it('loads 2215 reviewed questions from questions/*.json', () => {
    const all = loadAllQuestions()
    expect(all).toHaveLength(2215)
    expect(all.every((q) => q.reviewed)).toBe(true)
    expect(all.filter((q) => q.lang === 'en')).toHaveLength(1105)
    expect(all.filter((q) => q.lang === 'fr')).toHaveLength(1110)
  })

  it('derives categories from the data for the given language', () => {
    expect(getCategories('en')).toEqual([
      'geography',
      'history',
      'science',
      'arts-literature',
      'entertainment',
      'sports-leisure',
      'music',
      'food-drink',
      'technology',
      'recent-news',
    ])
    // fr banks mirror the en categories, plus the fr-only course bank
    expect(getCategories('fr')).toEqual([
      'geography',
      'history',
      'science',
      'arts-literature',
      'entertainment',
      'sports-leisure',
      'music',
      'food-drink',
      'technology',
      'recent-news',
      'course-materials',
    ])
  })

  it('draws the requested count without repeats within a game', () => {
    const { questions } = drawQuestions({ lang: 'en', categories: [], count: 10 })
    expect(questions).toHaveLength(10)
    const ids = new Set(questions.map((q) => q.id))
    expect(ids.size).toBe(10)
  })

  it('draws only from selected categories and requested language', () => {
    const { questions } = drawQuestions({ lang: 'en', categories: ['science'], count: 2 })
    expect(questions).toHaveLength(2)
    expect(questions.every((q) => q.category === 'science' && q.lang === 'en')).toBe(true)
  })

  it('draws only from the recent-news category', () => {
    const { questions } = drawQuestions({ lang: 'en', categories: ['recent-news'], count: 5 })
    expect(questions).toHaveLength(5)
    expect(questions.every((q) => q.category === 'recent-news' && q.reviewed)).toBe(true)
  })

  it('draws only the requested difficulty', () => {
    const { questions } = drawQuestions({ lang: 'en', categories: [], count: 5, difficulty: 1 })
    expect(questions.length).toBeGreaterThan(0)
    expect(questions.every((q) => q.difficulty === 1)).toBe(true)
  })

  it('prefers unseen questions and resets the pool when exhausted', () => {
    // Fill the seen window exactly: no reset. The next draw leaves fewer
    // unseen than requested (the window may have forgotten the oldest ids
    // once the pool outgrew SEEN_LIMIT), so the bank resets before drawing.
    const enPool = loadAllQuestions().filter((q) => q.lang === 'en').length
    const window = Math.min(SEEN_LIMIT, enPool - 1)
    const first = drawQuestions({ lang: 'en', categories: [], count: window })
    expect(first.poolReset).toBe(false)
    const secondCount = enPool - window + 1
    const second = drawQuestions({ lang: 'en', categories: [], count: secondCount })
    expect(second.poolReset).toBe(true)
    expect(second.questions).toHaveLength(secondCount)
  })

  it('keeps SEEN_LIMIT above the largest shipped pool with no eviction on a full draw', () => {
    const en = loadAllQuestions().filter((q) => q.lang === 'en').length
    const fr = loadAllQuestions().filter((q) => q.lang === 'fr').length
    expect(SEEN_LIMIT).toBeGreaterThan(Math.max(en, fr))
    // Whole-pool play must not evict anything: no silent recycle, and the
    // documented pool-reset banner stays the only repeat signal.
    drawQuestions({ lang: 'fr', categories: [], count: fr })
    expect(JSON.parse(store.get('quizzy.evicted-question-ids') ?? '[]')).toEqual([])
  })

  it('flags poolReset when a drawn id was evicted from the seen window', () => {
    const enPool = loadAllQuestions().filter((q) => q.lang === 'en')
    const real = enPool[0]
    // Overfill the window past SEEN_LIMIT with the real id oldest, so the
    // next save evicts it while synthetic seeds (never in the pool) pad it.
    const seeds = [real.id, ...Array.from({ length: SEEN_LIMIT + 4 }, (_, i) => `seed-${i}`)]
    store.set('quizzy.seen-question-ids', JSON.stringify(seeds))
    drawQuestions({ lang: 'en', categories: [], count: 1 })
    // The oldest seen id fell off into the evicted window.
    expect(JSON.parse(store.get('quizzy.evicted-question-ids') ?? '[]')).toContain(real.id)

    // Drawing exactly the remaining unseen questions stays in the fresh
    // branch (no blend), yet it must flag the reset: the evicted id came
    // back around and the player has answered it before.
    const second = drawQuestions({ lang: 'en', categories: [], count: enPool.length - 1 })
    expect(second.questions.map((q) => q.id)).toContain(real.id)
    expect(second.poolReset).toBe(true)
    // Back inside the window: the id leaves the evicted list.
    expect(JSON.parse(store.get('quizzy.evicted-question-ids') ?? '[]')).not.toContain(real.id)
  })

  it('caps draws at the available pool size per language', () => {
    const enPool = loadAllQuestions().filter((q) => q.lang === 'en').length
    // Ask for more than the pool holds: the draw must cap at the pool size
    // regardless of how large the bank grows.
    const overDraw = enPool + 500
    const { questions, poolReset } = drawQuestions({ lang: 'en', categories: [], count: overDraw })
    expect(questions).toHaveLength(enPool)
    // An over-draw of a full pool takes every question fresh.
    expect(poolReset).toBe(false)
    const second = drawQuestions({ lang: 'en', categories: [], count: overDraw })
    // The immediate redraw has no unseen questions left.
    expect(second.poolReset).toBe(true)
    const frPool = loadAllQuestions().filter((q) => q.lang === 'fr').length
    const fr = drawQuestions({ lang: 'fr', categories: [], count: frPool + 500 })
    expect(fr.questions).toHaveLength(frPool)
    expect(fr.questions.every((q) => q.lang === 'fr')).toBe(true)
  })

  it('blends unseen questions with the least recently seen repeats', () => {
    const category = 'recent-news'
    const pool = loadAllQuestions().filter((q) => q.lang === 'en' && q.category === category).length
    const first = drawQuestions({ lang: 'en', categories: [category], count: pool - 1 })
    expect(first.poolReset).toBe(false)
    const second = drawQuestions({ lang: 'en', categories: [category], count: 2 })
    expect(second.questions).toHaveLength(2)
    const overlap = second.questions.filter((q) => first.questions.some((f) => f.id === q.id))
    expect(overlap).toHaveLength(1)
    // The repeat is the first appended id: oldest seen refills first.
    expect(overlap[0].id).toBe(first.questions[0].id)
    expect(second.poolReset).toBe(true)
  })

  it('does not duplicate repeats when the seen list holds duplicate ids', () => {
    const category = 'recent-news'
    const pool = loadAllQuestions().filter((q) => q.lang === 'en' && q.category === category).length
    // Blend draws re-append repeat ids to the seen list; a later blend
    // drawing past the pool must not push the same question twice.
    drawQuestions({ lang: 'en', categories: [category], count: pool - 9 })
    drawQuestions({ lang: 'en', categories: [category], count: 12 })
    const third = drawQuestions({ lang: 'en', categories: [category], count: pool + 1 })
    expect(third.questions).toHaveLength(pool)
    expect(new Set(third.questions.map((q) => q.id)).size).toBe(pool)
  })

  it('persists the seen list without duplicate ids when a draw repeats (#139)', () => {
    const category = 'recent-news'
    const pool = loadAllQuestions().filter((q) => q.lang === 'en' && q.category === category).length
    // First draw leaves one unseen; the second must blend and re-append an
    // already-seen id, which used to duplicate it inside the stored list.
    drawQuestions({ lang: 'en', categories: [category], count: pool - 1 })
    const second = drawQuestions({ lang: 'en', categories: [category], count: 2 })
    expect(second.poolReset).toBe(true)
    const stored: string[] = JSON.parse(store.get('quizzy.seen-question-ids') ?? '[]')
    // One slot per id: the SEEN_LIMIT invariant depends on it.
    expect(new Set(stored).size).toBe(stored.length)
    // Recency survives the dedupe: the redrawn ids sit at the end (most
    // recent), not at their original older positions.
    expect(stored.slice(-second.questions.length)).toEqual(second.questions.map((q) => q.id))
    // The window now covers the whole category exactly once.
    expect(stored).toHaveLength(pool)
  })


  it('tracks seen ids across draws until reset', () => {
    const first = drawQuestions({ lang: 'en', categories: [], count: 5 })
    const second = drawQuestions({ lang: 'en', categories: [], count: 5 })
    const overlap = first.questions.filter((q) => second.questions.some((s) => s.id === q.id))
    expect(overlap).toHaveLength(0)
    resetSeenQuestions()
    // Draw all but one en question so the post-reset draw must intersect
    // the first draw's 5 questions.
    const enPool = loadAllQuestions().filter((q) => q.lang === 'en').length
    // Fill the seen window explicitly: the seen store keeps only the last
    // SEEN_LIMIT ids, so a draw-all-but-one larger than the window forgets
    // ids for window-size reasons, not reset reasons. The whole-pool draw
    // below must fit inside the window (the SEEN_LIMIT invariant test
    // fails first if a batch outgrows it).
    expect(enPool - 1).toBeLessThanOrEqual(SEEN_LIMIT)
    const third = drawQuestions({ lang: 'en', categories: [], count: enPool - 1 })
    const overlapAfterReset = first.questions.filter((q) => third.questions.some((s) => s.id === q.id))
    // All but one of 161 drawn excludes at most one of the first draw's 5.
    expect(overlapAfterReset.length).toBeGreaterThanOrEqual(4)
  })

  it('returns an empty result with no poolReset for an unknown language', () => {
    const { questions, poolReset } = drawQuestions({ lang: 'zz' as Lang, categories: [], count: 5 })
    expect(questions).toHaveLength(0)
    expect(poolReset).toBe(false)
  })

  it('draws only fr questions for the fr language', () => {
    const { questions } = drawQuestions({ lang: 'fr', categories: ['recent-news'], count: 5 })
    expect(questions).toHaveLength(5)
    expect(questions.every((q) => q.lang === 'fr' && q.id.startsWith('news-'))).toBe(true)
  })

  it('treats recent-news older than 18 months as stale', () => {
    const now = new Date('2028-04-15T12:00:00Z')
    const news = { category: 'recent-news', as_of: '2026-09-15' } as Question
    expect(isStale(news, now)).toBe(true) // 19 months old
    expect(isStale({ ...news, as_of: '2026-11-15' }, now)).toBe(false) // 17 months old
    expect(isStale({ ...news, category: 'history' }, now)).toBe(false)
    expect(isStale({ ...news, as_of: null }, now)).toBe(false)
    expect(isStale(news, now, 24)).toBe(false)
  })
})

// Cross-pool uniqueness (#44): the play-pool merge is the last gate. Even a
// bank registered directly via setCustomBank (bypassing the load-time
// normalization) cannot put a second pool entry next to a bundled question,
// where drawQuestions could return both in one draw.
describe('custom-bank merge collisions (#44)', () => {
  beforeEach(() => {
    setCustomBank([])
  })

  it('drops a custom item whose id already exists in the bundled pool', () => {
    const before = loadAllQuestions().length
    const bundled = loadAllQuestions()[0]
    // Same id, different ask: only the id collides.
    const impostor: Question = { ...bundled, category: 'custom', question: 'A different ask entirely?' }
    setCustomBank([impostor])
    const all = loadAllQuestions()
    expect(all).toHaveLength(before)
    expect(all.filter((q) => q.id === bundled.id)).toHaveLength(1)
  })

  it('drops a custom item whose normalized text already exists in the bundled pool', () => {
    const before = loadAllQuestions().length
    const bundled = loadAllQuestions()[0]
    // Different id, same ask in another case: the text normalization must
    // match the bundled side, not compare raw strings.
    const echo: Question = { ...bundled, id: 'custom-echo', category: 'custom', question: bundled.question.toUpperCase() }
    setCustomBank([echo])
    const all = loadAllQuestions()
    expect(all).toHaveLength(before)
    expect(all.some((q) => q.id === 'custom-echo')).toBe(false)
  })

  it('still merges a clean custom bank into the pool', () => {
    const before = loadAllQuestions().length
    const bundled = loadAllQuestions()[0]
    const clean: Question[] = [
      { ...bundled, id: 'custom-clean-1', category: 'custom', question: 'Entirely fresh ask one?' },
      { ...bundled, id: 'custom-clean-2', category: 'custom', question: 'Entirely fresh ask two?' },
    ]
    setCustomBank(clean)
    const all = loadAllQuestions()
    expect(all).toHaveLength(before + 2)
    expect(all.slice(-2).map((q) => q.id)).toEqual(['custom-clean-1', 'custom-clean-2'])
  })
})

// Host pack: the game-over tie-break draws ONE question from OUTSIDE the
// played pool. The pool filters match drawQuestions (lang, categories,
// difficulty), the game's own questions are excluded, and the seen window is
// only a preference (fresh first), never a hard wall.
describe('drawTieBreakQuestion', () => {
  beforeEach(() => {
    setCustomBank([])
    resetSeenQuestions()
  })

  // Clones a bundled question into a unique custom-bank entry, so every test
  // controls its exact pool size and no bundled id/text collides. lang is
  // pinned to 'en' because bundled[0] is a fr question.
  const bankQ = (id: string, over: Partial<Question> = {}): Question => ({
    ...loadAllQuestions()[0],
    id,
    lang: 'en',
    category: 'custom',
    question: `Tie-break ask ${id}?`,
    ...over,
  })

  it('never draws a question the game already played', () => {
    setCustomBank([bankQ('tb-1'), bankQ('tb-2'), bankQ('tb-3')])
    const drawn = drawTieBreakQuestion({ lang: 'en', categories: ['custom'], excludeIds: ['tb-1', 'tb-2'] })
    expect(drawn?.id).toBe('tb-3')
  })

  it('returns null when the played questions exhausted the filtered pool', () => {
    setCustomBank([bankQ('tb-1'), bankQ('tb-2')])
    const drawn = drawTieBreakQuestion({ lang: 'en', categories: ['custom'], excludeIds: ['tb-1', 'tb-2'] })
    expect(drawn).toBeNull()
  })

  it('prefers never-seen questions over seen ones', () => {
    setCustomBank([bankQ('tb-1'), bankQ('tb-2'), bankQ('tb-3')])
    store.set('quizzy.seen-question-ids', JSON.stringify(['tb-1', 'tb-2']))
    const drawn = drawTieBreakQuestion({ lang: 'en', categories: ['custom'], excludeIds: [] })
    expect(drawn?.id).toBe('tb-3')
  })

  it('falls back to a seen question when nothing fresh remains', () => {
    setCustomBank([bankQ('tb-1')])
    store.set('quizzy.seen-question-ids', JSON.stringify(['tb-1']))
    const drawn = drawTieBreakQuestion({ lang: 'en', categories: ['custom'], excludeIds: [] })
    expect(drawn?.id).toBe('tb-1')
  })

  it('records the drawn id in the seen window like any other draw', () => {
    setCustomBank([bankQ('tb-1'), bankQ('tb-2')])
    const drawn = drawTieBreakQuestion({ lang: 'en', categories: ['custom'], excludeIds: [] })
    expect(drawn).not.toBeNull()
    const stored: string[] = JSON.parse(store.get('quizzy.seen-question-ids') ?? '[]')
    expect(stored).toContain(drawn!.id)
  })

  it('applies the same pool filters as the game draw', () => {
    setCustomBank([
      bankQ('tb-easy'),
      bankQ('tb-fr', { lang: 'fr', question: 'Demande de départage ?' }),
      bankQ('tb-hard', { difficulty: 3 }),
    ])
    const drawn = drawTieBreakQuestion({ lang: 'en', categories: ['custom'], difficulty: 3, excludeIds: [] })
    expect(drawn?.id).toBe('tb-hard')
    expect(drawn?.lang).toBe('en')
  })
})
