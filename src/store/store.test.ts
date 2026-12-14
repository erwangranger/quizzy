import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { loadAllQuestions } from '../questions/questionBank'
import { setCustomBank } from '../customBank'
import type { Question } from '../questions/schema'
import { activeLocale, LANG_KEY, setLocale, t } from '../locales'
import { peekSavedGame, useGameStore } from './store'

// jsdom localStorage needs --localstorage-file; in-memory mock so the
// question bank's seen-question tracking and player names are deterministic
// in tests. Assigned directly on the existing window: vi.stubGlobal('window',
// …) throws in the vmThreads pool (Cannot redefine property), which runs
// these tests too.
const storage = new Map<string, string>()
Object.defineProperty(window, 'localStorage', {
  configurable: true,
  value: {
    getItem: (key: string) => (storage.has(key) ? storage.get(key) : null),
    setItem: (key: string, value: string) => void storage.set(key, value),
    removeItem: (key: string) => void storage.delete(key),
    clear: () => void storage.clear(),
  },
})

describe('starPowerOn timer', () => {
  beforeEach(() => {
    storage.clear()
    setCustomBank([])
    setActivePinia(createPinia())
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('stays lit for the full 1600ms after a single trigger', () => {
    const store = useGameStore()
    store.starPowerOn()
    expect(store.starPower).toBe(true)
    vi.advanceTimersByTime(1599)
    expect(store.starPower).toBe(true)
    vi.advanceTimersByTime(1)
    expect(store.starPower).toBe(false)
  })

  it('a second trigger restarts the 1600ms window instead of ending early', () => {
    const store = useGameStore()
    store.starPowerOn()
    vi.advanceTimersByTime(1000)
    store.starPowerOn()
    // The first timer would have fired at t=1600; it must have been cleared.
    vi.advanceTimersByTime(1000)
    expect(store.starPower).toBe(true)
    vi.advanceTimersByTime(600)
    expect(store.starPower).toBe(false)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('resetGame mid-animation clears the timer and the overlay', () => {
    const store = useGameStore()
    store.starPowerOn()
    vi.advanceTimersByTime(500)
    store.resetGame()
    expect(store.starPower).toBe(false)
    expect(vi.getTimerCount()).toBe(0)
    // Re-triggering after a reset still works normally.
    store.starPowerOn()
    expect(store.starPower).toBe(true)
    vi.advanceTimersByTime(1600)
    expect(store.starPower).toBe(false)
  })
})

describe('useGameStore', () => {
  beforeEach(() => {
    storage.clear()
    // Custom-bank module state is process-wide: never leak a bank set by one
    // test into the pool the next test validates against.
    setCustomBank([])
    setActivePinia(createPinia())
  })

  it('starts at the intro view in solo mode with default setup', () => {
    const store = useGameStore()
    expect(store.currentView).toBe('app-intro')
    expect(store.solo).toBe(true)
    expect(store.mode).toBe('solo')
    expect(store.setup).toEqual({
      lang: 'en',
      categories: [],
      count: 10,
      difficulty: undefined,
      players: 1,
      hideChoices: false,
      weightByDifficulty: false,
    })
  })

  it('follows the player count: 2+ players default to pass-and-play', () => {
    const store = useGameStore()
    store.setSetup({ players: 2 })
    expect(store.solo).toBe(false)
    expect(store.mode).toBe('pass-and-play')
    expect(store.setup.players).toBe(2)
    expect(store.players).toHaveLength(2)
    // An explicit quizmaster choice survives a player-count change
    store.setMultiplayerMode('quizmaster')
    store.setSetup({ players: 3 })
    expect(store.mode).toBe('quizmaster')
    // Back to one player: solo again, roster rebuilt
    store.setSetup({ players: 1 })
    expect(store.solo).toBe(true)
    expect(store.mode).toBe('solo')
    expect(store.players).toHaveLength(1)
    // Back to 2+ players: pass-and-play is the default again
    store.setSetup({ players: 2 })
    expect(store.mode).toBe('pass-and-play')
    expect(store.players).toHaveLength(2)
  })

  it('builds a roster of 1 to 4 players with localized default names', () => {
    const store = useGameStore()
    store.setSetup({ players: 4 })
    expect(store.players).toHaveLength(4)
    expect(store.players.map((p) => p.name)).toEqual(['Player 1', 'Player 2', 'Player 3', 'Player 4'])
    store.setSetup({ players: 1 })
    expect(store.players).toHaveLength(1)
    expect(store.mode).toBe('solo')
  })

  // Host pack: the quizmaster roster cap is lifted to 8 teams (answers on
  // paper), while pass-and-play stays capped at 4 (answers on this phone).
  it('lifts the quizmaster roster cap to 8 teams with localized default names', () => {
    const store = useGameStore()
    store.setSetup({ players: 8 })
    expect(store.players).toHaveLength(8)
    expect(store.players.map((p) => p.name)).toEqual([
      'Player 1',
      'Player 2',
      'Player 3',
      'Player 4',
      'Player 5',
      'Player 6',
      'Player 7',
      'Player 8',
    ])
    // Solo grew past the shared-phone cap: the mode lands on quizmaster,
    // never on pass-and-play.
    expect(store.mode).toBe('quizmaster')
  })

  it('keeps pass-and-play capped at 4 players', () => {
    const store = useGameStore()
    store.setSetup({ players: 4 })
    expect(store.mode).toBe('pass-and-play')
    // Growing the roster past the cap lifts the mode to quizmaster (also
    // when the explicit choice was pass-and-play, not the solo default).
    store.setSetup({ players: 6 })
    expect(store.mode).toBe('quizmaster')
    // The Starter disables the button there; the store refuses too instead
    // of silently trimming the 6-team roster.
    store.setMultiplayerMode('pass-and-play')
    expect(store.mode).toBe('quizmaster')
    expect(store.players).toHaveLength(6)
    // Back at the cap, the switch works again.
    store.setSetup({ players: 4 })
    store.setMultiplayerMode('pass-and-play')
    expect(store.mode).toBe('pass-and-play')
    // And an explicit quizmaster choice survives going back above the cap.
    store.setMultiplayerMode('quizmaster')
    store.setSetup({ players: 8 })
    expect(store.mode).toBe('quizmaster')
    expect(store.players).toHaveLength(8)
  })

  it('remembers edited player names in localStorage and reuses them', () => {
    const store = useGameStore()
    store.setSetup({ players: 2 })
    store.renamePlayer(0, 'Ada')
    expect(JSON.parse(storage.get('quizzy.player-names') ?? '[]')).toEqual(['Ada', 'Player 2'])
    // A new game (new pinia instance) reloads the saved names
    setActivePinia(createPinia())
    const next = useGameStore()
    next.setSetup({ players: 2 })
    expect(next.players.map((p) => p.name)).toEqual(['Ada', 'Player 2'])
  })

  // QA F3: a blank saved name must keep its slot, not shift later names left.
  it('round-trips a blank middle name: [Ann, "", Cy] keeps Cy in slot 3 (QA F3)', () => {
    const store = useGameStore()
    store.setSetup({ players: 3 })
    store.renamePlayer(0, 'Ann')
    store.renamePlayer(1, '')
    store.renamePlayer(2, 'Cy')
    expect(JSON.parse(storage.get('quizzy.player-names') ?? '[]')).toEqual(['Ann', '', 'Cy'])
    setActivePinia(createPinia())
    const next = useGameStore()
    next.setSetup({ players: 3 })
    expect(next.players.map((p) => p.name)).toEqual(['Ann', 'Player 2', 'Cy'])
  })

  it('reloads a saved [Ann, "", Cy] as [Ann, Player 2, Cy] (QA F3)', () => {
    storage.set('quizzy.player-names', JSON.stringify(['Ann', '', 'Cy']))
    const store = useGameStore()
    store.setSetup({ players: 3 })
    expect(store.players.map((p) => p.name)).toEqual(['Ann', 'Player 2', 'Cy'])
  })

  it('reloads an all-blank saved roster as the default names by slot (QA F3)', () => {
    storage.set('quizzy.player-names', JSON.stringify(['', '   ', '']))
    const store = useGameStore()
    store.setSetup({ players: 3 })
    expect(store.players.map((p) => p.name)).toEqual(['Player 1', 'Player 2', 'Player 3'])
  })

  it('reloads a trailing blank without shifting earlier names (QA F3)', () => {
    storage.set('quizzy.player-names', JSON.stringify(['Ann', 'Bo', '']))
    const store = useGameStore()
    store.setSetup({ players: 3 })
    expect(store.players.map((p) => p.name)).toEqual(['Ann', 'Bo', 'Player 3'])
  })

  it('treats a non-string saved entry as blank for its slot only (QA F3)', () => {
    storage.set('quizzy.player-names', JSON.stringify(['Ann', null, 'Cy']))
    const store = useGameStore()
    store.setSetup({ players: 3 })
    expect(store.players.map((p) => p.name)).toEqual(['Ann', 'Player 2', 'Cy'])
  })

  it('persists the language choice on setSetup — store and key move together (UX F13)', () => {
    setLocale('en')
    storage.clear()
    const store = useGameStore()
    // The Starter language buttons go through setSetup({ lang }): the store
    // and the persisted key must never drift apart. Only lang persists —
    // players, categories and count stay session state.
    store.setSetup({ lang: 'fr', categories: [] })
    expect(store.setup.lang).toBe('fr')
    expect(activeLocale.value).toBe('fr')
    expect(storage.get(LANG_KEY)).toBe('fr')

    store.setSetup({ lang: 'en' })
    expect(store.setup.lang).toBe('en')
    expect(activeLocale.value).toBe('en')
    expect(storage.get(LANG_KEY)).toBe('en')
  })

  it('writes nothing to the lang key when setup changes without a language (UX F13)', () => {
    setLocale('en')
    storage.clear()
    const store = useGameStore()
    // Players/categories/count are session state: touching them alone must
    // not persist anything under the lang key.
    store.setSetup({ players: 2, categories: ['geography'], count: 5 })
    expect(store.setup.players).toBe(2)
    expect(store.setup.count).toBe(5)
    expect(storage.has(LANG_KEY)).toBe(false)
  })

  it('draws from the local bank with shuffled 5-way choices', () => {
    const store = useGameStore()
    store.startGame()
    expect(store.currentView).toBe('app-game-board')
    expect(store.questions).toHaveLength(10)
    for (const q of store.questions) {
      expect(q.choices).toHaveLength(5)
      expect(q.choices.filter((c) => c.answer)).toHaveLength(1)
      expect(q.choices.map((c) => c.text).sort()).toEqual([q.correct_answer, ...q.incorrect_answers].sort())
      // Choices carry stable A–E labels in draw order
      expect(q.choices.map((c) => c.letter)).toEqual(['A', 'B', 'C', 'D', 'E'])
    }
  })

  it('labels the correct answer with a deterministic, rotating letter', () => {
    const store = useGameStore()
    store.startGame()
    const letters = store.questions.map((q) => q.choices.find((c) => c.answer)!.letter)
    // Deterministic: a second store (another instance/device) playing the
    // same drawn questions gets the same letter for every question.
    const fresh = useGameStore()
    fresh.questions = store.questions.map((q) => ({
      ...q,
      choices: q.choices.map((c) => ({ ...c })),
    }))
    expect(fresh.questions.map((q) => q.choices.find((c) => c.answer)!.letter)).toEqual(letters)
    // Rotating: a 10-question game must not put the right answer on one
    // letter throughout.
    expect(new Set(letters).size).toBeGreaterThan(2)
  })

  it('gives paired en/fr translations the same correct-answer letter', () => {
    // The store seeds the shuffle on the question id, normalizing fr ids
    // ("geo-fr-0001") to their en twin ("geo-0001"). Drawing both full banks
    // must therefore put each translation pair's correct answer on the same
    // letter — two players in different locales see the same right answer.
    const store = useGameStore()
    store.setSetup({ lang: 'fr', categories: [], count: 1000 })
    store.startGame()
    const frLetters = new Map(
      store.questions.map((q) => [q.id.replace('-fr-', '-'), q.choices.find((c) => c.answer)!.letter]),
    )
    store.setSetup({ lang: 'en', categories: [], count: 1000 })
    store.startGame()
    let pairs = 0
    for (const q of store.questions) {
      const frLetter = frLetters.get(q.id)
      if (frLetter === undefined) continue
      pairs++
      expect(frLetter).toBe(q.choices.find((c) => c.answer)!.letter)
    }
    expect(pairs).toBeGreaterThan(400)
  })

  it('honors setup: category filter and question count', () => {
    const store = useGameStore()
    store.setSetup({ categories: ['science'], count: 2 })
    store.startGame()
    expect(store.questions).toHaveLength(2)
    expect(store.questions.every((q) => q.category === 'science')).toBe(true)
  })

  it('scores one point per correct answer into history and total', () => {
    const store = useGameStore()
    store.startGame()
    store.score(0, 1)
    store.score(0, 1)
    store.score(0, 0)
    expect(store.players[0].score.total).toBe(2)
    expect(store.players[0].score.history).toEqual([
      { correct: true, incorrect: false, category: store.questions[0]?.category },
      { correct: true, incorrect: false, category: store.questions[0]?.category },
      { correct: false, incorrect: true, category: store.questions[0]?.category },
    ])
  })

  it('quizmaster mode: scores only the marked players on Next', () => {
    const store = useGameStore()
    store.setSetup({ players: 2 })
    store.setMultiplayerMode('quizmaster')
    store.setSetup({ players: 3 })
    expect(store.mode).toBe('quizmaster')
    // Pre-reveal: choices visible unless hide-choices was set
    expect(store.hiddenChoices).toBe(false)
    store.revealAnswer()
    // Revealing resets the marks for the round
    expect(store.marks).toEqual([false, false, false])
    expect(store.revealed).toBe(true)
    store.toggleMark(0)
    store.toggleMark(2)
    store.next()
    expect(store.players.map((p) => p.score.total)).toEqual([1, 0, 1])
    // Unmarked players still get a history row so dots stay aligned
    expect(store.players[1].score.history).toEqual([
      { correct: false, incorrect: true, category: store.questions[0]?.category },
    ])
    // Round advanced and marks cleared for the next question
    expect(store.round).toBe(1)
    expect(store.marks).toEqual([])
  })

  it('quizmaster mode with hide-choices: choices hidden until reveal', () => {
    const store = useGameStore()
    store.setSetup({ players: 2 })
    store.setMultiplayerMode('quizmaster')
    store.setSetup({ players: 2, hideChoices: true })
    store.startGame()
    expect(store.hiddenChoices).toBe(true)
    store.revealAnswer()
    expect(store.hiddenChoices).toBe(false)
    expect(store.revealed).toBe(true)
    // Next question hides the choices again
    store.next()
    expect(store.hiddenChoices).toBe(true)
  })

  it('pass-and-play: interstitial between players, reveal after the last', () => {
    const store = useGameStore()
    store.setSetup({ players: 2 })
    store.setMultiplayerMode('pass-and-play')
    store.setSetup({ players: 2 })
    store.startGame()
    expect(store.mode).toBe('pass-and-play')
    expect(store.revealed).toBe(false)
    // Player 1 answers
    const correct = store.questions[0].choices.find((c) => c.answer)!
    const wrong = store.questions[0].choices.find((c) => !c.answer)!
    store.answer(wrong)
    expect(store.answering).toBe(1)
    expect(store.revealed).toBe(false)
    // Player 2 answers; the round reveals automatically
    store.answer(correct)
    expect(store.answering).toBe(1)
    expect(store.revealed).toBe(true)
    expect(store.playerChoices[0]).toEqual(wrong)
    expect(store.playerChoices[1]).toEqual(correct)
    // Next scores both players
    store.next()
    expect(store.players.map((p) => p.score.total)).toEqual([0, 1])
    expect(store.players[0].score.history).toEqual([
      { correct: false, incorrect: true, category: store.questions[0]?.category },
    ])
    expect(store.players[1].score.history).toEqual([
      { correct: true, incorrect: false, category: store.questions[0]?.category },
    ])
    // Next round starts with a fresh answering index
    expect(store.round).toBe(1)
    expect(store.answering).toBe(0)
    expect(store.revealed).toBe(false)
  })

  it('solo answers every question itself with no interstitial turn handoff', () => {
    const store = useGameStore()
    store.startGame()
    expect(store.isPassAndPlay()).toBe(true)
    const correct = store.questions[0].choices.find((c) => c.answer)!
    store.answer(correct)
    // One player: the answer reveals immediately, no second answering turn
    expect(store.answering).toBe(0)
    expect(store.revealed).toBe(true)
    store.next()
    expect(store.players[0].score.total).toBe(1)
    expect(store.round).toBe(1)
  })

  it('ranks players with ties sharing a rank', () => {
    const store = useGameStore()
    store.setSetup({ players: 3 })
    store.startGame()
    store.score(0, 3)
    store.score(1, 3)
    store.score(2, 1)
    const ranked = store.ranking
    expect(ranked.map((r) => r.player.score.total)).toEqual([3, 3, 1])
    expect(ranked.map((r) => r.rank)).toEqual([1, 1, 3])
  })

  it('weights correct answers by difficulty when enabled', () => {
    const store = useGameStore()
    store.setSetup({
      players: 2,
      weightByDifficulty: true,
      count: 12,
      categories: ['geography', 'history', 'science', 'arts-literature', 'entertainment', 'sports-leisure'],
    })
    store.startGame()
    // The draw is random, so a 12-question game is not guaranteed to contain
    // both difficulty 1 and 2 (that assumption made this test flaky). Pin one
    // of each on the first two drawn questions instead.
    store.questions[0] = { ...store.questions[0], difficulty: 1 }
    store.questions[1] = { ...store.questions[1], difficulty: 2 }
    store.score(0, store.questions[0].difficulty!)
    store.score(1, store.questions[1].difficulty!)
    expect(store.players[0].score.total).toBe(1)
    expect(store.players[1].score.total).toBe(2)
  })

  it('scores one point per correct answer when weighting is off', () => {
    const store = useGameStore()
    store.setSetup({ weightByDifficulty: false })
    store.startGame()
    const hard = store.questions.findIndex((q) => q.difficulty === 2)
    expect(hard).toBeGreaterThanOrEqual(0)
    // scoreRound-style scoring without weighting still awards 1 point
    store.score(0, 1)
    expect(store.players[0].score.total).toBe(1)
    expect(store.players[0].score.history).toHaveLength(1)
  })

  it('scores a full quizmaster round through scoreRound with weighting', () => {
    const store = useGameStore()
    store.setSetup({ players: 2 })
    store.setMultiplayerMode('quizmaster')
    store.setSetup({ players: 2, weightByDifficulty: true, count: 12 })
    store.startGame()
    store.revealAnswer()
    store.toggleMark(0)
    store.toggleMark(1)
    store.scoreRound()
    const difficulty = store.questions[0].difficulty
    expect(store.players[0].score.total).toBe(difficulty)
    expect(store.players[1].score.total).toBe(difficulty)
  })

  it('ends the game after the last question and resets', () => {
    const store = useGameStore()
    store.setSetup({ count: 3 })
    store.startGame()
    for (let i = 0; i < 2; i++) store.next()
    expect(store.isGameOver).toBe(false)
    store.next()
    expect(store.isGameOver).toBe(true)
    store.resetGame()
    expect(store.isGameOver).toBe(false)
    expect(store.round).toBe(0)
    expect(store.questions).toHaveLength(0)
    expect(store.players[0].score.total).toBe(0)
    store.newGame()
    expect(store.currentView).toBe('app-intro')
    expect(store.solo).toBe(true)
    expect(store.mode).toBe('solo')
  })

  it('flags poolReset when the seen pool is exhausted', () => {
    const store = useGameStore()
    // Seen ids persist across games, so a second full-pool draw exhausts
    // the unseen pool and the bank resets recency before redrawing.
    const enPool = loadAllQuestions().filter((q) => q.lang === 'en').length
    store.setSetup({ count: enPool - 1 })
    store.startGame()
    expect(store.poolReset).toBe(false)
    store.resetGame()
    store.startGame()
    expect(store.poolReset).toBe(true)
  })

  it('breaks down correct answers per category', () => {
    const store = useGameStore()
    store.setSetup({
      count: 12,
      categories: ['geography', 'history', 'science', 'arts-literature', 'entertainment', 'sports-leisure'],
    })
    store.startGame()
    // Rows are stamped with the drawn question's category at score time
    store.players[0].score.history = store.questions.map((q) => ({
      correct: true,
      incorrect: false,
      category: q.category,
    }))
    const breakdown = store.categoryBreakdown[0]
    const scienceCount = store.questions.filter((q) => q.category === 'science').length
    expect(breakdown['science'] ?? 0).toBe(scienceCount)
  })

  it('credits post-skip answers to their own category, not the skipped one', () => {
    const store = useGameStore()
    store.setSetup({
      count: 3,
      categories: ['geography', 'science', 'history', 'arts-literature', 'entertainment', 'sports-leisure'],
    })
    store.startGame()
    // Answer q1, skip q2, answer q3 — each answer must be credited to its
    // own question's category, never the skipped question's. The draw may
    // pick the same category twice (2 questions per category in the bank),
    // so expectations are computed from the drawn questions.
    const first = store.questions[0].choices.find((c) => c.answer)!
    store.answer(first)
    store.next()
    store.skipRound()
    const third = store.questions[2].choices.find((c) => c.answer)!
    store.answer(third)
    store.next()
    const breakdown = store.categoryBreakdown[0]
    const q1cat = store.questions[0].category
    const q2cat = store.questions[1].category
    const q3cat = store.questions[2].category
    // q1 and q3 credited to their own categories (2 if the draw repeated
    // the category, 1 otherwise)
    expect(breakdown[q1cat]).toBe(q1cat === q3cat ? 2 : 1)
    expect(breakdown[q3cat]).toBe(q1cat === q3cat ? 2 : 1)
    // The skipped question's category appears only if q1 or q3 shares it
    const shared = (q1cat === q2cat ? 1 : 0) + (q3cat === q2cat ? 1 : 0)
    expect(breakdown[q2cat]).toBe(shared === 0 ? undefined : shared)
    // Never more correct rows than played rounds
    expect(store.players[0].score.history.filter((h) => h.correct)).toHaveLength(2)
  })

  it('skips a round: no history row, no score, round advances', () => {
    const store = useGameStore()
    store.setSetup({ count: 3 })
    store.startGame()
    store.skipRound()
    // Skipped questions record nothing: no score, no history row, and they
    // are excluded from the game-over total
    expect(store.players[0].score.total).toBe(0)
    expect(store.players[0].score.history).toEqual([])
    expect(store.answeredTotal).toBe(0)
    expect(store.round).toBe(1)
    expect(store.revealed).toBe(false)
    expect(store.isGameOver).toBe(false)
  })

  it('skip on the last question ends the game', () => {
    const store = useGameStore()
    store.setSetup({ count: 3 })
    store.startGame()
    store.skipRound()
    store.skipRound()
    store.skipRound()
    expect(store.round).toBe(2)
    expect(store.isGameOver).toBe(true)
  })

  it('ignores Next after game over: the hidden Next cannot re-score the final round', () => {
    const store = useGameStore()
    store.setSetup({ players: 2 })
    store.setMultiplayerMode('quizmaster')
    store.setSetup({ players: 2, count: 2 })
    store.startGame()
    store.revealAnswer()
    store.toggleMark(0)
    store.toggleMark(1)
    store.next()
    expect(store.isGameOver).toBe(false)
    // Final round: reveal, mark, Next. The last round ends the game without
    // advancing: marks, revealed and playerChoices survive under the modal.
    store.revealAnswer()
    store.toggleMark(0)
    store.next()
    expect(store.isGameOver).toBe(true)
    expect(store.round).toBe(1)
    expect(store.revealed).toBe(true)
    const totals = store.players.map((p) => p.score.total)
    const historyLengths = store.players.map((p) => p.score.history.length)
    expect(totals).not.toEqual([0, 0])
    // A second Enter on the (hidden, still-rendered) Next button must be a
    // no-op: no re-scored round, no doubled totals, no duplicate rows.
    store.next()
    expect(store.isGameOver).toBe(true)
    expect(store.round).toBe(1)
    expect(store.players.map((p) => p.score.total)).toEqual(totals)
    expect(store.players.map((p) => p.score.history.length)).toEqual(historyLengths)
  })

  it('ignores Skip after game over', () => {
    const store = useGameStore()
    store.setSetup({ count: 2 })
    store.startGame()
    store.skipRound()
    store.skipRound()
    expect(store.isGameOver).toBe(true)
    store.skipRound()
    expect(store.isGameOver).toBe(true)
    expect(store.round).toBe(1)
  })

  it('resets isGameOver in startGame and newGame', () => {
    const store = useGameStore()
    store.setSetup({ count: 2 })
    store.startGame()
    store.next()
    store.next()
    expect(store.isGameOver).toBe(true)
    // Rematch (game-over modal, New Game button): a bare startGame() must
    // not render the game-over modal over the fresh game.
    store.startGame()
    expect(store.isGameOver).toBe(false)
    expect(store.currentView).toBe('app-game-board')
    store.next()
    store.next()
    expect(store.isGameOver).toBe(true)
    // Menu / New Game from the modal returns to the Starter, game over off.
    store.newGame()
    expect(store.isGameOver).toBe(false)
    expect(store.currentView).toBe('app-intro')
  })

  it('skips a round in pass-and-play and quizmaster modes', () => {
    const store = useGameStore()
    store.setSetup({ players: 2 })
    store.setMultiplayerMode('pass-and-play')
    store.setSetup({ players: 2, count: 3 })
    store.startGame()
    store.skipRound()
    // Skipped rounds record nothing for anyone
    expect(store.players.map((p) => p.score.history)).toEqual([[], []])
    expect(store.players.every((p) => p.score.total === 0)).toBe(true)
    expect(store.round).toBe(1)

    const quiz = useGameStore()
    quiz.setSetup({ players: 2 })
    quiz.setMultiplayerMode('quizmaster')
    quiz.setSetup({ players: 2, count: 3 })
    quiz.startGame()
    quiz.skipRound()
    expect(quiz.players.map((p) => p.score.total)).toEqual([0, 0])
    expect(quiz.players[0].score.history).toEqual([])
    expect(quiz.round).toBe(1)
  })

  it('skipped questions shrink the dots: dots follow answered rounds', () => {
    const store = useGameStore()
    store.setSetup({ count: 3 })
    store.startGame()
    const correct = store.questions[0].choices.find((c) => c.answer)!
    store.answer(correct)
    store.next()
    store.skipRound()
    // One played round (correct) — the skipped round contributes no row
    expect(store.players[0].score.history).toEqual([
      { correct: true, incorrect: false, category: store.questions[0]?.category },
    ])
    expect(store.answeredTotal).toBe(1)
    expect(store.players[0].score.total).toBe(1)
  })

  it('answeredTotal excludes skipped questions: 7 of 10 played, not 7 of 10', () => {
    const store = useGameStore()
    store.setSetup({ count: 3 })
    store.startGame()
    // Answer 1, skip 1, answer 1 → 2 of 2 played
    const correct = store.questions[0].choices.find((c) => c.answer)!
    store.answer(correct)
    store.next()
    store.skipRound()
    const correct3 = store.questions[2].choices.find((c) => c.answer)!
    store.answer(correct3)
    store.next()
    expect(store.questions).toHaveLength(3)
    expect(store.answeredTotal).toBe(2)
    expect(store.players[0].score.total).toBe(2)
  })

  it('all-skip game: every round contributes nothing', () => {
    const skipped = useGameStore()
    skipped.setSetup({ count: 2 })
    skipped.startGame()
    skipped.skipRound()
    skipped.skipRound()
    expect(skipped.players[0].score.history).toEqual([])
    expect(skipped.players[0].score.total).toBe(0)
    expect(skipped.answeredTotal).toBe(0)
    expect(skipped.isGameOver).toBe(true)
  })

  it('leaving for the menu resets a paused/revealed state like game-over New Game', () => {
    const store = useGameStore()
    store.setSetup({ players: 2 })
    store.setMultiplayerMode('quizmaster')
    store.setSetup({ players: 2 })
    store.startGame()
    // Quit from a revealed, paused round (revealAnswer pauses the game)
    store.revealAnswer()
    expect(store.isPaused).toBe(true)
    expect(store.revealed).toBe(true)
    store.resetGame()
    store.newGame()
    expect(store.currentView).toBe('app-intro')
    expect(store.isPaused).toBe(false)
    expect(store.revealed).toBe(false)
    expect(store.questions).toHaveLength(0)
    // Play-mode setup survives the return to the Starter: Main Menu no
    // longer collapses the configuration back to solo
    expect(store.solo).toBe(false)
    expect(store.mode).toBe('quizmaster')
    expect(store.setup.players).toBe(2)
    expect(store.players).toHaveLength(2)
  })

  describe('saved game', () => {
    const KEY = 'quizzy.saved-game'

    it('writes a save after an answer and restores the same game', () => {
      const store = useGameStore()
      store.setSetup({ players: 2, count: 5 })
      store.startGame()
      expect(storage.has(KEY)).toBe(true)
      const first = store.questions[0].choices[0]
      store.answer(first)
      store.readyNext()
      store.answer(store.questions[0].choices[1])
      store.scoreRound()
      store.incrementRound()
      const { questions, round, players } = JSON.parse(JSON.stringify(store.$state))

      setActivePinia(createPinia())
      const fresh = useGameStore()
      expect(fresh.resumeGame()).toBe(true)
      expect(fresh.currentView).toBe('app-game-board')
      expect(fresh.round).toBe(round)
      expect(fresh.round).toBe(1)
      expect(fresh.questions).toEqual(questions)
      expect(fresh.players).toEqual(players)
      expect(fresh.mode).toBe('pass-and-play')
      expect(fresh.setup.count).toBe(5)
    })

    it('restores mid-round pass-and-play and quizmaster state', () => {
      const store = useGameStore()
      store.setSetup({ players: 2 })
      store.startGame()
      store.answer(store.questions[0].choices[0])
      expect(store.answering).toBe(1)
      setActivePinia(createPinia())
      const fresh = useGameStore()
      fresh.resumeGame()
      expect(fresh.answering).toBe(1)
      expect(fresh.isPaused).toBe(true)
      expect(fresh.playerChoices[0]?.text).toBe(store.questions[0].choices[0].text)
      expect(fresh.playerChoices[1]).toBeUndefined()

      fresh.setMultiplayerMode('quizmaster')
      fresh.startGame()
      fresh.revealAnswer()
      fresh.toggleMark(1)
      setActivePinia(createPinia())
      const again = useGameStore()
      again.resumeGame()
      expect(again.mode).toBe('quizmaster')
      expect(again.revealed).toBe(true)
      expect(again.marks).toEqual([false, true])
    })

    it('clears the save at game over, on reset and when a new game starts', () => {
      const store = useGameStore()
      store.setSetup({ count: 5 })
      store.startGame()
      store.score(0, 1)
      expect(storage.has(KEY)).toBe(true)
      for (let i = 0; i < 5; i++) store.next()
      expect(store.isGameOver).toBe(true)
      expect(storage.has(KEY)).toBe(false)

      store.resetGame()
      store.startGame()
      expect(storage.has(KEY)).toBe(true)
      store.resetGame()
      store.newGame()
      expect(storage.has(KEY)).toBe(false)

      store.startGame()
      storage.set(KEY, 'stale')
      store.startGame()
      expect(JSON.parse(storage.get(KEY)!).round).toBe(0)
    })

    it('ignores and discards corrupt JSON or a wrong version', () => {
      const store = useGameStore()
      store.startGame()
      const good = JSON.parse(storage.get(KEY)!)

      storage.set(KEY, '{not json')
      expect(peekSavedGame()).toBeNull()
      expect(storage.has(KEY)).toBe(false)

      storage.set(KEY, JSON.stringify({ ...good, version: 999 }))
      expect(peekSavedGame()).toBeNull()
      expect(storage.has(KEY)).toBe(false)

      storage.set(KEY, JSON.stringify({ ...good, round: 99 }))
      expect(useGameStore().resumeGame()).toBe(false)
    })

    it('discards a save whose question fails validation, not only shape checks (L6)', () => {
      const store = useGameStore()
      store.startGame()
      const good = JSON.parse(storage.get(KEY)!)
      // Shape-valid (choices is an array, the game is well-formed) but the
      // question breaks the schema: 3 distractors, not the required 4.
      const broken = structuredClone(good)
      broken.questions[1].incorrect_answers = broken.questions[1].incorrect_answers.slice(0, 3)
      storage.set(KEY, JSON.stringify(broken))
      expect(peekSavedGame()).toBeNull()
      expect(storage.has(KEY)).toBe(false)

      // An unplayable question in an otherwise good save is not resumed either.
      storage.set(
        KEY,
        JSON.stringify({ ...good, questions: [{ ...good.questions[0], question: '' }, ...good.questions.slice(1)] }),
      )
      expect(peekSavedGame()).toBeNull()
      expect(storage.has(KEY)).toBe(false)
    })

    it('resumes a save with an unknown setup.lang instead of crashing t()', () => {
      const store = useGameStore()
      store.startGame()
      const raw = JSON.parse(storage.get(KEY)!)
      raw.setup.lang = 'banana'
      storage.set(KEY, JSON.stringify(raw))
      // Valid in every field peekSavedGame() checks, so the save survives the
      // peek: only the lang is coerced, the game is not discarded.
      expect(peekSavedGame()).not.toBeNull()

      setActivePinia(createPinia())
      const fresh = useGameStore()
      expect(fresh.resumeGame()).toBe(true)
      // The store keeps its own lang; the unknown value never reaches
      // setLocale, so t() keeps working (before the guard, t() crashed on
      // messages['banana'] being undefined).
      expect(fresh.setup.lang).toBe('en')
      expect(['en', 'fr']).toContain(activeLocale.value)
      expect(() => t('app.title')).not.toThrow()
      // setLocale persists the locale under LANG_KEY (PR #107): an invalid
      // value must never land there, and the coerced 'en' is what the resume
      // actually persisted.
      expect(storage.get(LANG_KEY)).toBe('en')
      setLocale('en') // leave the shared locale as other tests found it
    })

    it('keeps working when storage throws', () => {
      const ls = window.localStorage
      const boom = () => {
        throw new Error('denied')
      }
      Object.assign(ls, { getItem: boom, setItem: boom, removeItem: boom })
      try {
        const store = useGameStore()
        expect(() => {
          store.startGame()
          store.answer(store.questions[0].choices[0])
          store.next()
          store.resetGame()
        }).not.toThrow()
        expect(peekSavedGame()).toBeNull()
        expect(store.resumeGame()).toBe(false)
      } finally {
        Object.assign(ls, {
          getItem: (key: string) => (storage.has(key) ? storage.get(key) : null),
          setItem: (key: string, value: string) => void storage.set(key, value),
          removeItem: (key: string) => void storage.delete(key),
        })
      }
    })

    it('pins every saved-game field through a write and a restore', () => {
      const store = useGameStore()
      // Every optional field set to a non-default value: quizmaster
      // open-answer play, weighted scoring, a language switch, a category
      // selection and a difficulty cap. A field dropped from writeSavedGame
      // or resumeGame fails here; without this pin, a resumed quizmaster
      // game leaks answers on screen and a resumed fr game renders English
      // (BACKLOG.md P2).
      store.setSetup({
        lang: 'fr',
        categories: ['geography'],
        count: 5,
        difficulty: 2,
        players: 2,
        hideChoices: true,
        weightByDifficulty: true,
      })
      store.setMultiplayerMode('quizmaster')
      store.startGame()

      // Quizmaster open-answer play saves hidden choices on the draw
      const initial = JSON.parse(storage.get(KEY)!)
      expect(initial.hiddenChoices).toBe(true)

      store.revealAnswer()
      store.toggleMark(1)
      // Flag rides the save; the end-to-end pool exhaustion trigger is
      // pinned by the 'flags poolReset when the seen pool is exhausted' test
      store.poolReset = true
      store.saveGame()

      const raw = JSON.parse(storage.get(KEY)!)
      // Exact key set: dropping a field from writeSavedGame fails here
      expect(Object.keys(raw).sort()).toEqual(
        [
          'version',
          'questions',
          'round',
          'players',
          'mode',
          'setup',
          'answering',
          'playerChoices',
          'revealed',
          'marks',
          'hiddenChoices',
          'isPaused',
          'poolReset',
        ].sort(),
      )
      expect(raw.hiddenChoices).toBe(false) // revealAnswer opened the choices back up
      expect(raw.poolReset).toBe(true)
      expect(raw.marks).toEqual([false, true])
      expect(raw.isPaused).toBe(true)
      expect(raw.setup).toEqual({
        lang: 'fr',
        categories: ['geography'],
        count: 5,
        difficulty: 2,
        players: 2,
        hideChoices: true,
        weightByDifficulty: true,
      })

      // Restore in a fresh store: every field lands back where it was
      setActivePinia(createPinia())
      const fresh = useGameStore()
      expect(fresh.resumeGame()).toBe(true)
      expect(fresh.currentView).toBe('app-game-board')
      expect(fresh.setup).toEqual({
        lang: 'fr',
        categories: ['geography'],
        count: 5,
        difficulty: 2,
        players: 2,
        hideChoices: true,
        weightByDifficulty: true,
      })
      expect(fresh.mode).toBe('quizmaster')
      expect(fresh.hiddenChoices).toBe(false)
      expect(fresh.poolReset).toBe(true)
      expect(fresh.marks).toEqual([false, true])
      expect(fresh.isPaused).toBe(true)
      // A resumed fr game renders fr, not English
      expect(activeLocale.value).toBe('fr')
      setLocale('en') // leave the shared locale as other tests found it
    })
  })

  describe('stale setup categories (#39)', () => {
    const KEY = 'quizzy.saved-game'

    const customQuestion = (n: number): Question => ({
      id: `custom-${String(n).padStart(4, '0')}`,
      lang: 'en',
      category: 'custom',
      difficulty: 1,
      question: 'Which river flows through the Gaspé Peninsula?',
      correct_answer: 'Saint Lawrence River',
      incorrect_answers: ['Ottawa River', 'Hudson River', 'Richelieu River', 'A very wide creek'],
      explanation: 'Montreal sits on an island at the confluence of the Saint Lawrence and Ottawa rivers.',
      source_url: null,
      as_of: null,
      origin: 'human',
      reviewed: true,
    })

    it('drops categories the current pool cannot supply on resumeGame', () => {
      // A save from a custom-bank session, reopened without the bank (the
      // installed PWA launches on start_url './' with no ?bank=): 'custom'
      // must not survive in the setup, or Start filters to zero questions.
      const store = useGameStore()
      store.setSetup({ count: 2 })
      store.startGame()
      const raw = JSON.parse(storage.get(KEY)!)
      raw.setup.categories = ['custom', 'science']
      storage.set(KEY, JSON.stringify(raw))

      setActivePinia(createPinia())
      const fresh = useGameStore()
      expect(fresh.resumeGame()).toBe(true)
      // The resumed game still plays its saved questions...
      expect(fresh.currentView).toBe('app-game-board')
      expect(fresh.questions).toHaveLength(2)
      // ...but the next draw is no longer filtered to an empty category.
      expect(fresh.setup.categories).toEqual(['science'])
    })

    it('keeps custom when the bank is loaded in this visit', () => {
      setCustomBank([customQuestion(1), customQuestion(2)])
      const store = useGameStore()
      store.setSetup({ count: 2 })
      store.startGame()
      const raw = JSON.parse(storage.get(KEY)!)
      raw.setup.categories = ['custom']
      storage.set(KEY, JSON.stringify(raw))

      setActivePinia(createPinia())
      const fresh = useGameStore()
      expect(fresh.resumeGame()).toBe(true)
      expect(fresh.setup.categories).toEqual(['custom'])
    })

    it('drops stale custom on newGame and startGame (rematch path)', () => {
      const store = useGameStore()
      store.setSetup({ categories: ['custom', 'science'] })
      store.newGame()
      expect(store.setup.categories).toEqual(['science'])

      // Rematch from the game-over modal (resetGame + startGame): the draw
      // must not filter to the empty custom category and die on the intro.
      store.setSetup({ categories: ['custom'] })
      store.startGame()
      expect(store.currentView).toBe('app-game-board')
      expect(store.questions.length).toBeGreaterThan(0)
      expect(store.setup.categories).toEqual([])
    })
  })

  // #142: browsers drop the WakeLockSentinel whenever the tab is hidden
  // (app switch, phone lock); the game must re-request the lock when the
  // board is visible again, or the keep-screen-on promise silently dies
  // for the rest of a quizmaster game. Pass-and-play never notices because
  // the phone stays on the quiz app; the quizmaster phone is the board.
  describe('wake lock re-acquire on visibilitychange (#142)', () => {
    let request: ReturnType<typeof vi.fn>

    const setVisibilityState = (state: 'visible' | 'hidden') => {
      // Shadow jsdom's prototype getter with an own configurable property.
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        get: () => state,
      })
    }
    const fireVisibilityChange = () => {
      document.dispatchEvent(new Event('visibilitychange'))
    }

    beforeEach(() => {
      request = vi.fn(async () => ({ release: async () => {} }))
      Object.defineProperty(navigator, 'wakeLock', {
        configurable: true,
        value: { request },
      })
      setVisibilityState('visible')
    })

    afterEach(() => {
      Reflect.deleteProperty(navigator as unknown as Record<string, unknown>, 'wakeLock')
      Reflect.deleteProperty(document, 'visibilityState')
    })

    // The setMultiplayerMode idiom from the quizmaster tests above: the
    // roster must exist (>= 2 players) before the mode is set, and a second
    // setSetup at the same player count leaves an explicit mode alone.
    function startQuizmasterGame(count: number) {
      const store = useGameStore()
      store.setSetup({ players: 2, count })
      store.setMultiplayerMode('quizmaster')
      store.setSetup({ players: 2, count })
      store.startGame()
      return store
    }

    it('re-requests the lock when the board becomes visible again after a hide', () => {
      const store = startQuizmasterGame(2)
      expect(store.mode).toBe('quizmaster')
      expect(store.currentView).toBe('app-game-board')
      // Game start acquired the lock once.
      expect(request).toHaveBeenCalledTimes(1)
      // App switch: tab hidden, the browser releases the sentinel. Nothing
      // re-acquires while the page stays hidden.
      setVisibilityState('hidden')
      fireVisibilityChange()
      expect(request).toHaveBeenCalledTimes(1)
      // Back on the board: the lock comes back.
      setVisibilityState('visible')
      fireVisibilityChange()
      expect(request).toHaveBeenCalledTimes(2)
    })

    it('re-requests after a resume too: the saved-game path gets the same guarantee', () => {
      startQuizmasterGame(2)
      setActivePinia(createPinia())
      const fresh = useGameStore()
      expect(fresh.resumeGame()).toBe(true)
      // Original start + the resume's own request.
      expect(request).toHaveBeenCalledTimes(2)
      // A hide/visible cycle mid-round re-acquires on the restored game.
      setVisibilityState('hidden')
      fireVisibilityChange()
      setVisibilityState('visible')
      fireVisibilityChange()
      expect(request).toHaveBeenCalledTimes(3)
    })

    it('does not re-acquire after game over or when back on the menu', () => {
      const store = startQuizmasterGame(1)
      expect(request).toHaveBeenCalledTimes(1)
      // Single round: game over, the lock was released on purpose.
      store.next()
      expect(store.isGameOver).toBe(true)
      fireVisibilityChange() // document is 'visible', but the game is over
      expect(request).toHaveBeenCalledTimes(1)
      // Leaving to the menu: no game on screen, no lock to keep.
      store.resetGame()
      store.newGame()
      expect(store.currentView).toBe('app-intro')
      fireVisibilityChange()
      expect(request).toHaveBeenCalledTimes(1)
    })

    it('pass-and-play and solo games never acquire or re-acquire', () => {
      const store = useGameStore()
      store.setSetup({ players: 2 })
      store.setMultiplayerMode('pass-and-play')
      store.setSetup({ players: 2 })
      store.startGame()
      expect(store.mode).toBe('pass-and-play')
      // requestWakeLock no-ops outside quizmaster mode...
      expect(request).toHaveBeenCalledTimes(0)
      // ...and the visibilitychange handler cannot acquire either.
      fireVisibilityChange()
      expect(request).toHaveBeenCalledTimes(0)

      const solo = useGameStore()
      solo.setSetup({ players: 1 })
      solo.startGame()
      expect(solo.mode).toBe('solo')
      fireVisibilityChange()
      expect(request).toHaveBeenCalledTimes(0)
    })
  })

  describe('night session', () => {
    const NIGHT_KEY = 'quizzy.night-session'
    const SAVED_KEY = 'quizzy.saved-game'

    beforeEach(() => {
      storage.clear()
      setCustomBank([])
      setActivePinia(createPinia())
    })

    // Two-player pass-and-play game: Player 1 takes the correct choice every
    // round, Player 2 a wrong one, so totals are deterministic (1 point per
    // round with weighting off).
    function newTwoPlayerGame(rounds: number): ReturnType<typeof useGameStore> {
      const store = useGameStore()
      store.setSetup({ players: 2, count: rounds })
      store.startGame()
      return store
    }

    function playRounds(store: ReturnType<typeof useGameStore>, rounds: number): void {
      for (let r = 0; r < rounds; r++) {
        store.answer(store.questions[r].choices.find((c) => c.answer)!)
        store.answer(store.questions[r].choices.find((c) => !c.answer)!)
        store.next()
      }
    }

    it('records the finished game at game over (next path)', () => {
      const store = newTwoPlayerGame(2)
      playRounds(store, 2)
      expect(store.isGameOver).toBe(true)
      expect(store.night).not.toBeNull()
      expect(store.night!.games).toBe(1)
      expect(store.night!.entries).toEqual([
        { name: 'Player 1', games: [2] },
        { name: 'Player 2', games: [0] },
      ])
      expect(JSON.parse(storage.get(NIGHT_KEY)!).games).toBe(1)
    })

    it('rematch continues the night: game 2 folds into game 1 by index', () => {
      const store = newTwoPlayerGame(2)
      playRounds(store, 2)
      const startedAt = store.night!.startedAt
      store.resetGame()
      // The board reset clears the render state but keeps the durable night.
      expect(store.night).toBeNull()
      expect(storage.has(NIGHT_KEY)).toBe(true)
      store.startGame() // the modal's Rematch path (resetGame + startGame)
      playRounds(store, 2)
      expect(store.isGameOver).toBe(true)
      expect(store.night!.games).toBe(2)
      // Same night: the first game's start survives the fold.
      expect(store.night!.startedAt).toBe(startedAt)
      expect(store.night!.entries).toEqual([
        { name: 'Player 1', games: [2, 2] },
        { name: 'Player 2', games: [0, 0] },
      ])
    })

    it('modal New Game (discardNight) starts a fresh night on the next game', () => {
      const store = newTwoPlayerGame(2)
      playRounds(store, 2)
      store.discardNight()
      expect(storage.has(NIGHT_KEY)).toBe(false)
      expect(store.night).toBeNull()
      store.resetGame()
      store.startGame()
      playRounds(store, 2)
      // A brand-new night: only game 2's points, game count 1.
      expect(store.night!.games).toBe(1)
      expect(store.night!.entries).toEqual([
        { name: 'Player 1', games: [2] },
        { name: 'Player 2', games: [0] },
      ])
    })

    it('endNight freezes the standings and clears the session', () => {
      const store = newTwoPlayerGame(2)
      playRounds(store, 2)
      const frozen = store.night
      store.endNight()
      expect(store.night).toBeNull()
      expect(store.nightEnded).toEqual(frozen)
      expect(storage.has(NIGHT_KEY)).toBe(false)
    })

    it('a newly recorded game clears a leftover crowning', () => {
      const store = newTwoPlayerGame(2)
      playRounds(store, 2)
      store.endNight()
      expect(store.nightEnded).not.toBeNull()
      store.resetGame()
      store.startGame()
      playRounds(store, 2)
      expect(store.nightEnded).toBeNull()
      // The ended night was cleared from storage: this game-over seeds fresh.
      expect(store.night!.games).toBe(1)
    })

    it('a roster-size change starts a fresh night instead of misfolding', () => {
      const store = newTwoPlayerGame(2)
      playRounds(store, 2)
      store.setSetup({ players: 3, count: 2 })
      store.startGame()
      playRounds(store, 2)
      expect(store.night!.games).toBe(1)
      expect(store.night!.entries).toHaveLength(3)
    })

    it('skip on the last question records the night too', () => {
      const store = newTwoPlayerGame(1)
      store.skipRound()
      expect(store.isGameOver).toBe(true)
      expect(store.night!.games).toBe(1)
      expect(store.night!.entries).toEqual([
        { name: 'Player 1', games: [0] },
        { name: 'Player 2', games: [0] },
      ])
    })

    // Solo game-overs must record nothing (QA defect t_bbbb376b). These go
    // through the real next()/skipRound() game-over path: the direct
    // isGameOver fixture elsewhere never fires recordNight, which is how the
    // gap shipped.
    function newSoloGame(rounds: number): ReturnType<typeof useGameStore> {
      const store = useGameStore()
      store.setSetup({ players: 1, count: rounds })
      store.startGame()
      return store
    }

    it('a solo game-over records no night (next path)', () => {
      const store = newSoloGame(2)
      store.answer(store.questions[0].choices.find((c) => c.answer)!)
      store.next()
      store.answer(store.questions[1].choices.find((c) => c.answer)!)
      store.next()
      expect(store.isGameOver).toBe(true)
      expect(store.solo).toBe(true)
      expect(store.night).toBeNull()
      expect(store.nightEnded).toBeNull()
      expect(storage.has(NIGHT_KEY)).toBe(false)
    })

    it('a solo game-over records no night (skip path)', () => {
      const store = newSoloGame(1)
      store.skipRound()
      expect(store.isGameOver).toBe(true)
      expect(store.solo).toBe(true)
      expect(store.night).toBeNull()
      expect(storage.has(NIGHT_KEY)).toBe(false)
    })

    it('a solo game-over neither folds into nor rewrites a stored night', () => {
      const store = newTwoPlayerGame(2)
      playRounds(store, 2) // a real multiplayer night sits in storage
      const nightJson = storage.get(NIGHT_KEY)!
      store.resetGame()
      store.setSetup({ players: 1, count: 1 })
      store.startGame()
      store.skipRound()
      expect(store.isGameOver).toBe(true)
      expect(store.solo).toBe(true)
      // Stale storage is left alone on purpose: byte-identical, not folded
      // into, not reset (the staleness rule and roster reseed handle it).
      expect(storage.get(NIGHT_KEY)).toBe(nightJson)
      expect(JSON.parse(nightJson).games).toBe(1)
    })

    it('a stale night is discarded at the next game over, not folded into', () => {
      const store = newTwoPlayerGame(2)
      playRounds(store, 2)
      // Age the stored night past the 12h window without playing anything.
      const night = JSON.parse(storage.get(NIGHT_KEY)!)
      night.lastGameAt = Date.now() - 13 * 60 * 60 * 1000
      storage.set(NIGHT_KEY, JSON.stringify(night))
      store.resetGame()
      store.startGame()
      playRounds(store, 2)
      expect(store.night!.games).toBe(1)
      expect(store.night!.entries).toEqual([
        { name: 'Player 1', games: [2] },
        { name: 'Player 2', games: [0] },
      ])
    })

    it('a saved game and the night coexist; resume leaves the night untouched', () => {
      const store = newTwoPlayerGame(2)
      playRounds(store, 2) // game 1 over: night recorded
      const nightJson = storage.get(NIGHT_KEY)!
      store.resetGame()
      store.startGame() // game 2 begins: its save sits beside the night key
      store.answer(store.questions[0].choices.find((c) => c.answer)!)
      store.answer(store.questions[0].choices.find((c) => !c.answer)!)
      store.next() // round 1 starts, save updated
      expect(storage.has(SAVED_KEY)).toBe(true)
      expect(storage.get(NIGHT_KEY)).toBe(nightJson)

      // A reload killed the pinia state: resume the saved game 2.
      setActivePinia(createPinia())
      const fresh = useGameStore()
      expect(fresh.night).toBeNull()
      expect(fresh.resumeGame()).toBe(true)
      // The resume read the saved game only: the night session is byte-equal.
      expect(storage.get(NIGHT_KEY)).toBe(nightJson)
      // Finishing the resumed game folds it into the existing night.
      fresh.answer(fresh.questions[1].choices.find((c) => c.answer)!)
      fresh.answer(fresh.questions[1].choices.find((c) => !c.answer)!)
      fresh.next()
      expect(fresh.isGameOver).toBe(true)
      expect(fresh.night!.games).toBe(2)
      expect(fresh.night!.entries).toEqual([
        { name: 'Player 1', games: [2, 2] },
        { name: 'Player 2', games: [0, 0] },
      ])
    })

    it('a resumed game with a different roster size seeds a fresh night', () => {
      newTwoPlayerGame(2)
      playRounds(useGameStore(), 2) // game 1 over: 2-entry night in storage
      const roster = useGameStore()
      roster.setSetup({ players: 3, count: 1 })
      roster.startGame() // a 3-player game 2 in progress
      setActivePinia(createPinia())
      const fresh = useGameStore()
      expect(fresh.resumeGame()).toBe(true)
      fresh.answer(fresh.questions[0].choices.find((c) => c.answer)!)
      fresh.answer(fresh.questions[0].choices.find((c) => !c.answer)!)
      fresh.answer(fresh.questions[0].choices.find((c) => !c.answer)!)
      fresh.next()
      // The 2-entry night cannot absorb a 3-player game: fresh night.
      expect(fresh.night!.games).toBe(1)
      expect(fresh.night!.entries).toHaveLength(3)
    })
  })

  // Host pack: a quizmaster game that ends with several teams sharing rank 1
  // draws one tie-break question from OUTSIDE the played pool. The host
  // reveals it in the game-over modal and calls the winner; scores and the
  // shared rank stay untouched. Pass-and-play keeps the shared-rank display.
  describe('quizmaster tie-break', () => {
    it('ranks a 3+ way tie with competition ranking, no zero ranks', () => {
      // Latent main bug the 8-team cap makes routine: the old tie resolution
      // copied the previous entry's UNRESOLVED rank, so from the third tied
      // team on the game-over board showed "1, 1, 0, 0...".
      const store = useGameStore()
      store.setSetup({ players: 5, count: 1 })
      store.setMultiplayerMode('quizmaster')
      store.startGame()
      // Four teams correct, one wrong: rank 1 shared by four, rank 5 last.
      store.marks = [true, true, true, true, false]
      store.next()
      expect(store.isGameOver).toBe(true)
      expect(store.ranking.map((entry) => entry.rank)).toEqual([1, 1, 1, 1, 5])
      expect(store.ranking.map((entry) => entry.player.name)).toEqual([
        'Player 1',
        'Player 2',
        'Player 3',
        'Player 4',
        'Player 5',
      ])
    })

    it('draws a tie-break when the game ends with rank 1 shared', () => {
      const store = useGameStore()
      store.setSetup({ players: 2, count: 1 })
      store.setMultiplayerMode('quizmaster')
      store.startGame()
      expect(store.questions).toHaveLength(1)
      // Both teams marked correct: they share rank 1 at game over.
      store.marks = [true, true]
      store.next()
      expect(store.isGameOver).toBe(true)
      expect(store.tieBreak).not.toBeNull()
      // Outside the played pool: never one of the game's questions.
      expect(store.questions.map((q) => q.id)).not.toContain(store.tieBreak!.id)
      // Shaped like any game question: exactly one correct choice.
      expect(store.tieBreak!.choices.filter((c) => c.answer)).toHaveLength(1)
    })

    it('draws no tie-break for an untied quizmaster game', () => {
      const store = useGameStore()
      store.setSetup({ players: 2, count: 1 })
      store.setMultiplayerMode('quizmaster')
      store.startGame()
      store.marks = [true, false]
      store.next()
      expect(store.isGameOver).toBe(true)
      expect(store.tieBreak).toBeNull()
    })

    it('keeps the shared-rank display in pass-and-play (no tie-break)', () => {
      const store = useGameStore()
      store.setSetup({ players: 2, count: 1 })
      store.startGame()
      expect(store.mode).toBe('pass-and-play')
      // Nobody answers the last round: 0-0, rank 1 shared, and the modal
      // must stay the plain ranking.
      store.next()
      expect(store.isGameOver).toBe(true)
      expect(store.tieBreak).toBeNull()
    })

    it('skips the tie-break when the pool has nothing left to draw', () => {
      // A two-question custom bank fully played: the tie-break draw has
      // nothing outside the played pool, so the modal keeps the tie as-is.
      const bundled = loadAllQuestions()[0]
      setCustomBank([
        { ...bundled, id: 'tb-only-1', lang: 'en', category: 'custom', question: 'Bank ask one?' },
        { ...bundled, id: 'tb-only-2', lang: 'en', category: 'custom', question: 'Bank ask two?' },
      ])
      const store = useGameStore()
      store.setSetup({ players: 2, count: 2, categories: ['custom'] })
      store.setMultiplayerMode('quizmaster')
      store.startGame()
      expect(store.questions).toHaveLength(2)
      // Both rounds played, both teams correct on each: 2-2, rank 1 shared.
      store.marks = [true, true]
      store.next()
      expect(store.isGameOver).toBe(false)
      store.next()
      expect(store.isGameOver).toBe(true)
      expect(store.tieBreak).toBeNull()
    })

    it('clears the tie-break on resetGame and on a fresh startGame', () => {
      const store = useGameStore()
      store.setSetup({ players: 2, count: 1 })
      store.setMultiplayerMode('quizmaster')
      store.startGame()
      store.marks = [true, true]
      store.next()
      expect(store.tieBreak).not.toBeNull()
      // New Game from the modal: resetGame runs first and must not leave the
      // tie-break where a later untied game-over could render it.
      store.resetGame()
      expect(store.tieBreak).toBeNull()
      store.newGame()
      store.setMultiplayerMode('quizmaster')
      store.startGame()
      store.marks = [true, false]
      store.next()
      expect(store.isGameOver).toBe(true)
      expect(store.tieBreak).toBeNull()
    })
  })
})
