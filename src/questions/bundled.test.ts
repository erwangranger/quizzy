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

import { bundledPoolIndex, bundledQuestions, poolCollision, resetBundledPool } from './bundled'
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

  it('validates the full bank once, never again until reset', () => {
    bundledQuestions()
    const afterFirst = validateCalls.n
    // One full-bank validation minimum; every shipped question went through
    // the validator exactly on this first build.
    expect(afterFirst).toBeGreaterThanOrEqual(1300)
    // The exact loop the finding calls out: reactive getter, chip counts,
    // draws, sanitize — dozens of loadAllQuestions() rounds per session.
    for (let i = 0; i < 50; i++) bundledQuestions()
    expect(validateCalls.n).toBe(afterFirst)
    // The reset valve must actually re-validate (the cache is a cache, not
    // a frozen module).
    resetBundledPool()
    bundledQuestions()
    expect(validateCalls.n).toBeGreaterThan(afterFirst)
  })
})
