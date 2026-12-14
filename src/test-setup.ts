// Runs once per test file (vitest setupFiles). The question draw (drawQuestions,
// drawTieBreakQuestion in questionBank.ts) shuffles with Math.random, so an
// unseeded run can pick a different subset of the bank each time. That made
// store.test.ts and game-over-modal.test.ts flaky in CI. Every test file now
// starts from the same seeded Math.random, so the draws are identical on every
// run. Set QUIZZY_TEST_SEED to replay a different draw sequence (used to sweep
// seeds and surface order-dependent assertions).
//
// Replaces the global directly rather than with vi.spyOn, so the per-test
// vi.restoreAllMocks() calls in some files cannot restore an unseeded random.

const seedText = process.env.QUIZZY_TEST_SEED ?? 'quizzy'

// FNV-1a over the seed text gives the mulberry32 starting state.
let state = 0x811c9dc5
for (let i = 0; i < seedText.length; i++) {
  state ^= seedText.charCodeAt(i)
  state = Math.imul(state, 0x01000193)
}

Math.random = () => {
  state = (state + 0x6d2b79f5) | 0
  let t = Math.imul(state ^ (state >>> 15), 1 | state)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
