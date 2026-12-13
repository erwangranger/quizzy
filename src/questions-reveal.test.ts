// F3: the answer reveal must reach screen readers. The result block (correct
// answer, explanation, source) plus the per-player score live in ONE polite
// role="status" region that mounts with the reveal; the flag tray's own
// status messages (flag-copied / flag-sent) stay separate regions, never
// nested inside the reveal region.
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

describe('F3 reveal live region', () => {
  beforeEach(() => {
    storage.clear()
    setActivePinia(createPinia())
    // openFlag() copies the report to the clipboard as a fallback; jsdom has
    // no clipboard, so stand one in for the flag-tray separation test.
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: () => Promise.resolve() },
    })
  })

  function mountSoloQuestion() {
    const store = useGameStore()
    store.setup.lang = 'en'
    store.setup.players = 1
    store.questions = [makeQuestion('q-1')]
    store.round = 0
    const wrapper = mount(Questions)
    return { store, wrapper }
  }

  it('mounts one polite status region with the reveal, carrying the correct answer and the score', async () => {
    const { store, wrapper } = mountSoloQuestion()
    // Nothing announced before the reveal.
    expect(wrapper.find('.reveal-result').exists()).toBe(false)

    store.answer(store.questions[0].choices.find((c) => c.answer)!)
    await flushPromises()

    const region = wrapper.find('.reveal-result')
    expect(region.exists()).toBe(true)
    expect(region.attributes('role')).toBe('status')
    const text = region.text()
    // Result half of the announcement: the correct answer text itself.
    expect(text).toContain('Paris')
    // Score half: the per-player tally announces with the result, not after
    // it and not twice.
    expect(text).toContain('Player 1')
    expect(text).toMatch(/1\b/)
  })

  it('keeps the score mirror in lockstep with the visible tally', async () => {
    const { store, wrapper } = mountSoloQuestion()
    store.answer(store.questions[0].choices.find((c) => c.answer)!)
    await flushPromises()

    const mirror = wrapper.findAll('.reveal-result .sr-only').map((p) => p.text())
    expect(mirror).toHaveLength(store.players.length)
    const tally = wrapper.find('.tally').text()
    mirror.forEach((line) => expect(tally).toContain(line))
  })

  it('keeps the flag tray status a separate region outside the reveal region', async () => {
    const { store, wrapper } = mountSoloQuestion()
    store.answer(store.questions[0].choices.find((c) => c.answer)!)
    await flushPromises()

    await wrapper.find('.flag-btn').trigger('click')
    await flushPromises()

    const region = wrapper.find('.reveal-result')
    const copied = wrapper.find('.flag-copied')
    expect(copied.exists()).toBe(true)
    expect(copied.attributes('role')).toBe('status')
    // Separate region: a different element, not nested inside the reveal
    // region (and the tray itself lives outside it too).
    expect(copied.element).not.toBe(region.element)
    expect(region.element.contains(copied.element)).toBe(false)
    expect(region.element.contains(wrapper.find('.flag').element)).toBe(false)
  })

  it('quizmaster: the region announces at the reveal without waiting for marks', async () => {
    const store = useGameStore()
    store.setup.lang = 'en'
    store.setup.players = 2
    store.players = [
      { name: 'Player 1', score: { history: [], total: 0 } },
      { name: 'Player 2', score: { history: [], total: 0 } },
    ]
    store.mode = 'quizmaster'
    store.questions = [makeQuestion('q-1')]
    store.round = 0
    const wrapper = mount(Questions)

    store.revealAnswer()
    await flushPromises()

    const region = wrapper.find('.reveal-result')
    expect(region.exists()).toBe(true)
    expect(region.attributes('role')).toBe('status')
    expect(region.text()).toContain('Paris')
    // Both players' score lines are part of the announcement.
    const mirror = wrapper.findAll('.reveal-result .sr-only').map((p) => p.text())
    expect(mirror).toHaveLength(2)
    expect(mirror[0]).toContain('Player 1')
    expect(mirror[1]).toContain('Player 2')
  })
})
