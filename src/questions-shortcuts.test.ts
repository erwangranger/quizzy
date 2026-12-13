// F9: keyboard answer shortcuts. On a fresh question, digits 1-5 and letters
// A-E pick the matching answer button for the current player, identical to a
// tap. The shortcuts go inert at the reveal, while paused, during the
// pass-and-play handoff interstitial and at game over, and ignore modifier
// chords plus events rising from form fields.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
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

function press(key: string, init: KeyboardEventInit = {}) {
  window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }))
}

describe('F9 keyboard answer shortcuts', () => {
  beforeEach(() => {
    storage.clear()
    setActivePinia(createPinia())
  })

  function mountSoloGame(questionCount = 2) {
    const store = useGameStore()
    store.setup.lang = 'en'
    store.setup.players = 1
    store.questions = Array.from({ length: questionCount }, (_, i) => makeQuestion(`q-${i + 1}`))
    store.round = 0
    const wrapper = mount(Questions)
    return { store, wrapper }
  }

  it('pressing 2 on a fresh question selects answer B', async () => {
    const { store, wrapper } = mountSoloGame()
    expect(store.revealed).toBe(false)

    press('2')
    await flushPromises()

    // Recorded as the current player's pick: the B button's choice.
    expect(store.playerChoices[0]).toBe(store.questions[0].choices[1])
    // Solo answering goes straight to the reveal, same as a tap.
    expect(store.revealed).toBe(true)
    expect(wrapper.find('.reveal').exists()).toBe(true)
  })

  it('pressing E on a fresh question selects answer E', async () => {
    const { store } = mountSoloGame()

    press('e')
    await flushPromises()

    expect(store.playerChoices[0]).toBe(store.questions[0].choices[4])
  })

  it('letter and digit corners map to the same buttons (1/a -> A, E with caps lock, 6 out of range)', async () => {
    const { store } = mountSoloGame(3)

    press('1')
    await flushPromises()
    expect(store.playerChoices[0]).toBe(store.questions[0].choices[0])
    expect(store.revealed).toBe(true)

    // Next question: shortcuts are live again for the new round.
    store.next()
    await flushPromises()
    press('E') // caps lock produces the uppercase key, no modifier bit
    await flushPromises()
    expect(store.playerChoices[0]).toBe(store.questions[1].choices[4])

    store.next()
    await flushPromises()
    press('6') // only 1-5 / A-E are mapped
    await flushPromises()
    expect(store.revealed).toBe(false)
    expect(store.playerChoices[0]).toBeUndefined()
  })

  it('shortcuts are inert at the reveal', async () => {
    const { store } = mountSoloGame()
    store.answer(store.questions[0].choices.find((c) => !c.answer)!)
    await flushPromises()
    expect(store.revealed).toBe(true)
    const picked = store.playerChoices[0]

    press('1')
    press('e')
    await flushPromises()

    // No new answer recorded, no round advanced: the reveal stays up.
    expect(store.playerChoices[0]).toBe(picked)
    expect(store.revealed).toBe(true)
    expect(store.round).toBe(0)
  })

  it('no answer while paused (the buttons are disabled there too)', async () => {
    const { store } = mountSoloGame()
    store.isPaused = true

    press('2')
    await flushPromises()

    expect(store.playerChoices[0]).toBeUndefined()
    expect(store.revealed).toBe(false)
  })

  it('no answer during the pass-and-play handoff interstitial', async () => {
    const store = useGameStore()
    store.setup.lang = 'en'
    store.setup.players = 2
    store.players = [
      { name: 'Player 1', score: { history: [], total: 0 } },
      { name: 'Player 2', score: { history: [], total: 0 } },
    ]
    store.mode = 'pass-and-play'
    store.questions = [makeQuestion('q-1'), makeQuestion('q-2')]
    store.round = 0
    mount(Questions)

    // Player 1 answers by tap: the phone pauses for the interstitial.
    store.answer(store.questions[0].choices.find((c) => !c.answer)!)
    await flushPromises()
    expect(store.isPaused).toBe(true)
    expect(store.answering).toBe(1)

    press('2')
    await flushPromises()

    // Player 2's pick is untouched: the interstitial owns the screen.
    expect(store.playerChoices[1]).toBeUndefined()
    expect(store.revealed).toBe(false)
  })

  it('no answer while the game-over modal is up', async () => {
    const { store } = mountSoloGame()
    store.isGameOver = true

    press('2')
    await flushPromises()

    expect(store.playerChoices[0]).toBeUndefined()
    expect(store.revealed).toBe(false)
  })

  it('modifier chords are ignored', async () => {
    const { store } = mountSoloGame()

    press('2', { ctrlKey: true })
    press('2', { shiftKey: true })
    press('2', { altKey: true })
    press('2', { metaKey: true })
    await flushPromises()

    expect(store.playerChoices[0]).toBeUndefined()
    expect(store.revealed).toBe(false)
  })

  it('events rising from form fields are ignored', async () => {
    const { store } = mountSoloGame()
    const input = document.createElement('input')
    document.body.appendChild(input)
    try {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: '2', bubbles: true, cancelable: true }))
      await flushPromises()
      expect(store.playerChoices[0]).toBeUndefined()
    } finally {
      input.remove()
    }
  })

  it('pass-and-play: the shortcut answers as the current player, identical to a tap', async () => {
    const store = useGameStore()
    store.setup.lang = 'en'
    store.setup.players = 2
    store.players = [
      { name: 'Player 1', score: { history: [], total: 0 } },
      { name: 'Player 2', score: { history: [], total: 0 } },
    ]
    store.mode = 'pass-and-play'
    store.questions = [makeQuestion('q-1'), makeQuestion('q-2')]
    store.round = 0
    mount(Questions)

    // Player 1 keys 3: recorded as player 1's pick, phone pauses.
    press('3')
    await flushPromises()
    expect(store.playerChoices[0]).toBe(store.questions[0].choices[2])
    expect(store.answering).toBe(1)
    expect(store.isPaused).toBe(true)

    // Player 2 takes the phone (interstitial Ready), keys 4: the reveal.
    store.readyNext()
    await flushPromises()
    press('4')
    await flushPromises()
    expect(store.playerChoices[1]).toBe(store.questions[0].choices[3])
    expect(store.revealed).toBe(true)
  })

  it('quizmaster: shortcuts never answer, with hidden or visible choices', async () => {
    const store = useGameStore()
    store.setup.lang = 'en'
    store.setup.players = 2
    store.players = [
      { name: 'Player 1', score: { history: [], total: 0 } },
      { name: 'Player 2', score: { history: [], total: 0 } },
    ]
    store.mode = 'quizmaster'
    store.questions = [makeQuestion('q-1'), makeQuestion('q-2')]
    store.round = 0
    mount(Questions)

    // Open-answer play: choices hidden until the reveal.
    store.hiddenChoices = true
    press('2')
    await flushPromises()
    expect(store.revealed).toBe(false)

    // Choices visible (no hide-choices): still no answer, same as a tap.
    store.hiddenChoices = false
    press('2')
    await flushPromises()
    expect(store.revealed).toBe(false)
    expect(store.playerChoices[0]).toBeUndefined()
  })
})
