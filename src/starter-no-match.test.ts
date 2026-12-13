// Zero-match filter: when the current setup can supply no question, the
// Starter disables Start and shows the no-match message, and startGame() never
// silently draws nothing. The preview (store.hasQuestions / countDrawable) is
// pure: reading it must not touch the seen pool.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import Starter from './components/Starter.vue'
import { useGameStore } from './store/store'
import { setLocale, t } from './locales'
import { setCustomBank } from './customBank'
import { countDrawable, drawQuestions, getCategories, loadAllQuestions } from './questions/questionBank'
import type { Category, Question } from './questions/schema'

enableAutoUnmount(afterEach)

const storage = new Map<string, string>()
const localStorageMock = {
  getItem: (key: string) => storage.get(key) ?? null,
  setItem: (key: string, value: string) => void storage.set(key, value),
  removeItem: (key: string) => void storage.delete(key),
  clear: () => void storage.clear(),
}
Object.defineProperty(window, 'localStorage', { value: localStorageMock })

// One English difficulty-1 question in the custom category. Filtering to
// difficulty 3 on the custom category is a guaranteed zero-match setup,
// independent of the shipped banks. The text must not collide with a bundled
// question: the cross-pool uniqueness gate would drop it silently.
const customQuestion: Question = {
  id: 'custom-no-match-1',
  lang: 'en',
  category: 'custom',
  difficulty: 1,
  question: 'Zero-match fixture: which answer is the test answer?',
  correct_answer: 'Alpha',
  incorrect_answers: ['Beta', 'Gamma', 'Delta', 'Epsilon'],
  explanation: '',
  source_url: null,
  as_of: null,
  origin: 'human',
  reviewed: true,
}

function startButton(wrapper: ReturnType<typeof mount<typeof Starter>>) {
  return wrapper.find('button.start')
}

function noMatch(wrapper: ReturnType<typeof mount<typeof Starter>>) {
  return wrapper.find('.no-match')
}

beforeEach(() => {
  storage.clear()
  setLocale('en')
  setCustomBank([])
  setActivePinia(createPinia())
})

describe('Starter zero-match filter', () => {
  it('zero questions: Start is disabled and the no-match message is visible', async () => {
    setCustomBank([customQuestion], 'no-match-bank')
    // Guard the fixture itself: a dropped custom question would make the
    // zero-match setup match the whole pool and pass for the wrong reason.
    expect(loadAllQuestions().some((q) => q.id === customQuestion.id)).toBe(true)
    const store = useGameStore()
    store.noteBankChanged()
    store.setSetup({ lang: 'en', categories: ['custom'], difficulty: 3 })
    expect(store.hasQuestions).toBe(false)

    const wrapper = mount(Starter)
    await nextTick()

    expect(startButton(wrapper).attributes('disabled')).toBeDefined()
    expect(noMatch(wrapper).exists()).toBe(true)
    expect(noMatch(wrapper).text()).toContain(t('starter.noMatch'))
    expect(noMatch(wrapper).text()).toContain(t('starter.noMatchHint'))
  })

  it('zero questions: clicking the disabled Start draws nothing and keeps the view', async () => {
    setCustomBank([customQuestion], 'no-match-bank')
    const store = useGameStore()
    store.noteBankChanged()
    store.setSetup({ lang: 'en', categories: ['custom'], difficulty: 3 })
    store.currentView = 'app-intro'
    const wrapper = mount(Starter)
    await nextTick()

    await startButton(wrapper).trigger('click')

    expect(store.currentView).toBe('app-intro')
    expect(store.questions).toHaveLength(0)
    expect(storage.has('quizzy.seen-question-ids')).toBe(false)
  })

  it('zero questions: startGame() from a reset board lands on the Starter, not a blank board', () => {
    setCustomBank([customQuestion], 'no-match-bank')
    const store = useGameStore()
    store.noteBankChanged()
    store.setSetup({ lang: 'en', categories: ['custom'], difficulty: 3 })
    store.currentView = 'app-game-board'
    const before = JSON.stringify([...storage.entries()])

    store.startGame()

    expect(store.currentView).toBe('app-intro')
    expect(store.questions).toHaveLength(0)
    // Nothing drawn: the seen pool is byte-identical to before the call
    expect(JSON.stringify([...storage.entries()])).toBe(before)
  })

  it('>=1 question: Start is enabled, no message, and a click starts a game', async () => {
    const store = useGameStore()
    store.setSetup({ lang: 'en', categories: [], difficulty: undefined })
    expect(store.hasQuestions).toBe(true)

    const wrapper = mount(Starter)
    await nextTick()

    expect(startButton(wrapper).attributes('disabled')).toBeUndefined()
    expect(noMatch(wrapper).exists()).toBe(false)

    await startButton(wrapper).trigger('click')

    expect(store.currentView).toBe('app-game-board')
    expect(store.questions).toHaveLength(store.setup.count)
  })

  it('reading the preview does not touch the seen pool', () => {
    const store = useGameStore()
    // Seed a seen pool so a stray write would be visible
    drawQuestions({ lang: 'en', categories: [], count: 3 })
    store.setSetup({ lang: 'en', categories: [], difficulty: 1 })
    const before = JSON.stringify([...storage.entries()])
    expect(before).toContain('quizzy.seen-question-ids')

    for (let i = 0; i < 5; i++) expect(store.hasQuestions).toBe(true)

    expect(JSON.stringify([...storage.entries()])).toBe(before)
  })

  it('preview count matches what the draw can supply, for every lang, difficulty and category', () => {
    const langs = ['en', 'fr'] as const
    const difficulties = [undefined, 1, 2, 3] as const
    for (const lang of langs) {
      const categories: Category[] = [...getCategories(lang)]
      const sets: Category[][] = [[], ...categories.map((c) => [c])]
      for (const difficulty of difficulties) {
        for (const cats of sets) {
          const expected = loadAllQuestions().filter(
            (q) =>
              q.lang === lang &&
              (cats.length === 0 || cats.includes(q.category)) &&
              (difficulty === undefined || q.difficulty === difficulty),
          ).length
          const preview = countDrawable({ lang, categories: cats, difficulty })
          expect(preview).toBe(expected)
          storage.clear()
          const drawn = drawQuestions({ lang, categories: cats, count: 100000, difficulty })
          expect(drawn.questions).toHaveLength(preview)
        }
      }
    }
  })
})
