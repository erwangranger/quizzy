// Regression/behavior tests for the F8 focus hand-off: when the reveal opens,
// the Next button receives keyboard focus (the disabled answer buttons just
// dropped focus to the page wrapper, forcing keyboard users to re-Tab from
// the top of the page every question), Enter on it advances the round, and
// the game-over modal never loses focus back to the hidden board.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { enableAutoUnmount, flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import App from './App.vue'
import Questions from './components/Questions.vue'
import { useGameStore, type GameQuestion } from './store/store'

enableAutoUnmount(afterEach)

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

function makeQuestion(id: string): GameQuestion {
  return {
    id,
    lang: 'en',
    category: 'geography',
    difficulty: 1,
    question: `Question ${id}?`,
    correct_answer: 'Paris',
    incorrect_answers: ['Lyon', 'Marseille', 'Nice', 'Toulouse'],
    explanation: 'Paris has been the capital since 987 CE.',
    source_url: 'https://en.wikipedia.org/wiki/Paris',
    as_of: '2026-01-15',
    origin: 'human',
    reviewed: true,
    choices: [
      { text: 'Paris', answer: true, letter: 'A', classes: { correct: false, incorrect: false } },
      { text: 'Lyon', answer: false, letter: 'B', classes: { correct: false, incorrect: false } },
      { text: 'Marseille', answer: false, letter: 'C', classes: { correct: false, incorrect: false } },
      { text: 'Nice', answer: false, letter: 'D', classes: { correct: false, incorrect: false } },
      { text: 'Toulouse', answer: false, letter: 'E', classes: { correct: false, incorrect: false } },
    ],
  }
}

// Answer by predicate, never by index: the store shuffles choices with a
// seeded shuffle, so index picks flip test outcomes between runs.
const wrongChoice = (q: GameQuestion) => q.choices.find((c) => !c.answer)!

// The Next button: the only .primary action in the footer once the reveal is
// up (Skip hides, the quizmaster Reveal button is quizmaster-only).
function nextButton(wrapper: VueWrapper) {
  return wrapper.find('.foot-actions button.primary')
}

// focus() and document.activeElement only work for elements connected to the
// document, so every mount attaches to the body (enableAutoUnmount detaches).
function mountAttached(component: Parameters<typeof mount>[0], options: Record<string, unknown> = {}) {
  return mount(component, { attachTo: document.body, ...options })
}

describe('F8 focus hand-off to the Next button', () => {
  beforeEach(() => {
    storage.clear()
    setActivePinia(createPinia())
  })

  it('solo: answering moves focus to the Next button at the reveal', async () => {
    const store = useGameStore()
    store.setup.lang = 'en'
    store.setup.players = 1
    store.questions = [makeQuestion('q-1'), makeQuestion('q-2')]
    store.round = 0
    const wrapper = mountAttached(Questions)

    // The real flow: a click on an answer button runs store.answer().
    store.answer(wrongChoice(store.questions[0]))
    await flushPromises()

    expect(store.revealed).toBe(true)
    const next = nextButton(wrapper)
    expect(next.exists()).toBe(true)
    expect(document.activeElement).toBe(next.element)
  })

  it('solo: Enter on the focused Next button advances to the next question', async () => {
    const store = useGameStore()
    store.setup.lang = 'en'
    store.setup.players = 1
    store.questions = [makeQuestion('q-1'), makeQuestion('q-2')]
    store.round = 0
    const wrapper = mountAttached(Questions)

    store.answer(wrongChoice(store.questions[0]))
    await flushPromises()
    const next = nextButton(wrapper)
    expect(document.activeElement).toBe(next.element)

    // Enter on a focused button fires click; the round must advance.
    await next.trigger('click')
    expect(store.round).toBe(1)
    expect(store.revealed).toBe(false)
  })

  it('pass-and-play: focus moves only when the last player answers', async () => {
    const store = useGameStore()
    store.setup.lang = 'en'
    store.setup.players = 2
    store.mode = 'pass-and-play'
    store.players = [
      { name: 'Player 1', score: { history: [], total: 0 } },
      { name: 'Player 2', score: { history: [], total: 0 } },
    ]
    store.questions = [makeQuestion('q-1'), makeQuestion('q-2')]
    store.round = 0
    const wrapper = mountAttached(Questions)

    // First player answers: the phone pauses for the pass-the-phone
    // interstitial, no reveal yet, so nothing may take focus.
    store.answer(wrongChoice(store.questions[0]))
    await flushPromises()
    expect(store.revealed).toBe(false)
    expect(nextButton(wrapper).exists()).toBe(false)
    expect(document.activeElement).toBe(document.body)

    // Second (last) player answers: the reveal opens, focus lands on Next.
    store.answer(wrongChoice(store.questions[0]))
    await flushPromises()
    expect(store.revealed).toBe(true)
    const next = nextButton(wrapper)
    expect(next.exists()).toBe(true)
    expect(document.activeElement).toBe(next.element)
  })

  it('does not move focus when the reveal happens while the game is over', async () => {
    const store = useGameStore()
    store.setup.lang = 'en'
    store.setup.players = 1
    store.questions = [makeQuestion('q-1')]
    store.round = 0
    const wrapper = mountAttached(Questions)

    // The modal (mounted by App on isGameOver) owns focus and the board is
    // inert; a revealed flip under those conditions must not steal focus.
    store.isGameOver = true
    store.revealAnswer()
    await flushPromises()

    expect(store.revealed).toBe(true)
    const next = nextButton(wrapper)
    expect(next.exists()).toBe(true)
    expect(document.activeElement).not.toBe(next.element)
    expect(document.activeElement).toBe(document.body)
  })

  it('app: at game over the modal keeps focus and the board does not steal it back', async () => {
    const store = useGameStore()
    await store.startGame()
    store.questions = store.questions.slice(0, 1)
    store.setup.count = 1
    const wrapper = mountAttached(App)

    // Solo answer on the last question: the reveal opens, focus lands on Next.
    store.answer(wrongChoice(store.questions[0]))
    await flushPromises()
    const next = nextButton(wrapper)
    expect(next.exists()).toBe(true)
    expect(document.activeElement).toBe(next.element)

    // Enter on Next: next() sets isGameOver, the modal mounts and focuses its
    // own dialog; the board must not bounce focus back to the Next button.
    await next.trigger('click')
    await flushPromises()

    expect(store.isGameOver).toBe(true)
    const dialog = wrapper.find('.modal[role="dialog"]')
    expect(dialog.exists()).toBe(true)
    expect(document.activeElement).toBe(dialog.element)
  })
})
