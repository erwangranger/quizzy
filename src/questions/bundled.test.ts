import { beforeEach, describe, expect, it, vi } from 'vitest'

// Count every validateQuestion call through a mocked wrapper, so the memo
// regression is pinned by call counts, not wall-clock timings. vi.hoisted
// keeps the counter alive inside the hoisted factory.
const validateCalls = vi.hoisted(() => ({ n: 0 }))
vi.mock('./schema', async (importOriginal) => {
  const orig = await importOriginal<typeof import('./schema')>()
  return {
    ...orig,
    validateQuestion: (item: unknown) => {
      validateCalls.n += 1
      return orig.validateQuestion(item)
    },
  }
})

import { bundledPoolIndex, bundledQuestions, newsHorizon, poolCollision, resetBundledPool } from './bundled'
import enNewsBank from '../../questions/recent-news.json'
import frNewsBank from '../../questions/fr-recent-news.json'
import type { Question } from './schema'

// The bundled pool memo (#135): the import.meta.glob input is static at
// runtime, so the validated pool and its derived index must be built once
// and reused, no matter how often loadAllQuestions() runs (reactive
// categories getter, Starter chip counts, every draw). resetBundledPool()
// is the test-isolation valve, the same discipline as resetBankCounts().
describe('bundled pool memoization (#135)', () => {
  beforeEach(() => {
    resetBundledPool()
  })

  it('returns the same array reference on every call', () => {
    const first = bundledQuestions()
    const second = bundledQuestions()
    expect(second).toBe(first)
    expect(first.length).toBeGreaterThan(0)
  })

  it('rebuilds after resetBundledPool with identical content', () => {
    const first = bundledQuestions()
    resetBundledPool()
    const second = bundledQuestions()
    expect(second).not.toBe(first)
    expect(second).toEqual(first)
  })

  it('serves one pool index for the cached pool, with or without an explicit argument', () => {
    const pool = bundledQuestions()
    const noArg = bundledPoolIndex()
    const again = bundledPoolIndex()
    const explicit = bundledPoolIndex(pool)
    expect(again).toBe(noArg)
    expect(explicit).toBe(noArg)
    // The index covers exactly the cached pool (ids are unique across it).
    expect(noArg.ids.size).toBe(pool.length)
    expect(noArg.texts.size).toBe(pool.length)
  })

  it('builds a fresh index for a caller-supplied array without touching the cache', () => {
    const cached = bundledPoolIndex()
    const adhocPool: Question[] = bundledQuestions().slice(0, 2)
    const adhoc = bundledPoolIndex(adhocPool)
    expect(adhoc).not.toBe(cached)
    expect(adhoc.ids.size).toBe(2)
    // The cache still serves the bundled pool afterwards.
    expect(bundledPoolIndex()).toBe(cached)
  })

  it('keeps poolCollision working through the memoized index', () => {
    const q = bundledQuestions()[0]
    expect(poolCollision(q, bundledPoolIndex())).toBe('id')
  })

  it('validates the full bank once, never again until reset', async () => {
    // The vitest setup preloads the banks through bundled.ts before this file's
    // schema mock applies, so this test takes a fresh module graph: the mocked
    // validator is then the one the bank's validation calls.
    vi.resetModules()
    const fresh = await import('./bundled')
    await fresh.loadAllBundledBanks()
    fresh.bundledQuestions()
    const afterFirst = validateCalls.n
    // One full-bank validation minimum; every shipped question went through
    // the validator exactly on this first build.
    expect(afterFirst).toBeGreaterThanOrEqual(1300)
    // The exact loop the finding calls out: reactive getter, chip counts,
    // draws, sanitize — dozens of loadAllQuestions() rounds per session.
    for (let i = 0; i < 50; i++) fresh.bundledQuestions()
    expect(validateCalls.n).toBe(afterFirst)
    // The reset valve must actually re-validate (the cache is a cache, not
    // a frozen module).
    fresh.resetBundledPool()
    fresh.bundledQuestions()
    expect(validateCalls.n).toBeGreaterThan(afterFirst)
  })
})

// The news horizon (#148): max as_of over the reviewed recent-news questions
// of one language, read from the RAW modules (no staleness filter), shown on
// the About meta line as the news-coverage signal.
describe('newsHorizon (#148)', () => {
  beforeEach(() => {
    resetBundledPool()
  })

  function makeNews(overrides: Partial<Question> & Pick<Question, 'id' | 'lang'>): Question {
    return {
      category: 'recent-news',
      difficulty: 2,
      question: 'In December 2026, did the fixture event happen?',
      correct_answer: 'Yes',
      incorrect_answers: ['No', 'Perhaps', 'Never', 'Sometimes'],
      explanation: 'The fixture source says so.',
      source_url: 'https://example.com/news',
      as_of: '2026-12-01',
      origin: 'human',
      reviewed: true,
      ...overrides,
    }
  }

  function maxAsOf(bank: readonly { as_of: unknown }[]): string | null {
    const dates = bank.map((q) => q.as_of).filter((d): d is string => typeof d === 'string')
    return dates.length > 0 ? dates.sort().at(-1)! : null
  }

  it('equals the max as_of on disk in questions/recent-news.json for en', () => {
    expect(newsHorizon('en')).toBe(maxAsOf(enNewsBank))
  })

  it('equals the max as_of on disk in questions/fr-recent-news.json for fr', () => {
    expect(newsHorizon('fr')).toBe(maxAsOf(frNewsBank))
  })

  it('memoizes per language and resetBundledPool clears the horizon cache', () => {
    const en = newsHorizon('en')
    const fr = newsHorizon('fr')
    expect(en).not.toBeNull()
    expect(newsHorizon('en')).toBe(en)
    expect(newsHorizon('fr')).toBe(fr)
    // After reset the value is rebuilt from the same raw pool, so it reads
    // identical even though the memo slot was cleared.
    resetBundledPool()
    expect(newsHorizon('en')).toBe(en)
  })

  it('counts an as_of older than 18 months toward the horizon: the stale exclusion must not apply', () => {
    // A single aged item is still the horizon: the About signal must read
    // "coverage ended here", not hide behind the 18-month play cutoff.
    const old = makeNews({ id: 'news-20240501-01', lang: 'en', as_of: '2024-05-01' })
    expect(newsHorizon('en', [old])).toBe('2024-05-01')
    // With a fresher item present, the max wins.
    const pool = [old, makeNews({ id: 'news-20240601-01', lang: 'en', as_of: '2024-06-01' })]
    expect(newsHorizon('en', pool)).toBe('2024-06-01')
  })

  it('excludes unreviewed, non-news and other-language items from the max', () => {
    const pool = [
      makeNews({ id: 'news-20261201-01', lang: 'en', as_of: '2026-12-01' }),
      makeNews({ id: 'news-20261202-01', lang: 'en', as_of: '2026-12-02', reviewed: false }),
      makeNews({ id: 'news-20261203-01', lang: 'en', as_of: '2026-12-03', category: 'history' }),
      makeNews({ id: 'news-20261204-01', lang: 'fr', as_of: '2026-12-04' }),
    ]
    expect(newsHorizon('en', pool)).toBe('2026-12-01')
    expect(newsHorizon('fr', pool)).toBe('2026-12-04')
  })

  it('returns null when the language has no news questions', () => {
    expect(newsHorizon('en', [])).toBeNull()
    expect(
      newsHorizon('en', [makeNews({ id: 'hist-0001', lang: 'en', category: 'history', source_url: null, as_of: null })]),
    ).toBeNull()
  })

  it('a caller-supplied pool never poisons the memoized horizon', () => {
    const before = newsHorizon('en')
    expect(
      newsHorizon('en', [makeNews({ id: 'news-20200101-01', lang: 'en', as_of: '2020-01-01' })]),
    ).toBe('2020-01-01')
    expect(newsHorizon('en')).toBe(before)
  })
})
