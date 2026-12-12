// Category chip counts: every Starter category chip states how many
// questions it can actually supply ("Geography (12)"), the same "name (N)"
// shape the shipped-bank chips show. The number must mirror the draw filter
// exactly (lang + selected difficulty over the active pool), so the covers
// here compute the expected counts independently from loadAllQuestions()
// and compare them against the rendered chips: default setup, a difficulty
// switch, a custom-bank load (the bankEpoch reactivity path), and a
// language switch.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import Starter from './components/Starter.vue'
import { useGameStore } from './store/store'
import { categoryLabel, setLocale } from './locales'
import { setCustomBank } from './customBank'
import { categoryCounts, loadAllQuestions } from './questions/questionBank'
import type { Category, Question } from './questions/schema'

enableAutoUnmount(afterEach)

// localStorage is not implemented in jsdom
const storage = new Map<string, string>()
const localStorageMock = {
  getItem: (key: string) => storage.get(key) ?? null,
  setItem: (key: string, value: string) => void storage.set(key, value),
  removeItem: (key: string) => void storage.delete(key),
  clear: () => void storage.clear(),
}
Object.defineProperty(window, 'localStorage', { value: localStorageMock })

// Only the category chips: the shipped-banks chips live in a .chips too
// once the custom fold is open, so exclude that container here.
function categoryChipTexts(wrapper: ReturnType<typeof mount<typeof Starter>>): string[] {
  return wrapper.findAll('.chips:not(.shipped-banks) button').map((b) => b.text())
}

// Independent expectation: pool supply per category for one lang under the
// same filter drawQuestions runs (lang + optional difficulty). Built from
// loadAllQuestions() directly, not from categoryCounts, so the assertions
// test the wiring rather than restating the implementation.
function expectedCounts(lang: 'en' | 'fr', difficulty?: 1 | 2 | 3): Partial<Record<Category, number>> {
  const counts: Partial<Record<Category, number>> = {}
  for (const q of loadAllQuestions()) {
    if (q.lang !== lang) continue
    if (difficulty !== undefined && q.difficulty !== difficulty) continue
    counts[q.category] = (counts[q.category] ?? 0) + 1
  }
  return counts
}

function expectChipsMatch(wrapper: ReturnType<typeof mount<typeof Starter>>, lang: 'en' | 'fr', difficulty?: 1 | 2 | 3) {
  const expected = expectedCounts(lang, difficulty)
  const chips = categoryChipTexts(wrapper)
  // One chip per category the pool serves for this language, each labeled
  // "Name (N)" with N equal to the category's supply under this filter.
  expect(chips).toHaveLength(Object.keys(expected).length)
  for (const [category, n] of Object.entries(expected)) {
    expect(chips).toContain(`${categoryLabel(category)} (${n})`)
  }
}

beforeEach(() => {
  storage.clear()
  setLocale('en')
  setCustomBank([])
  setActivePinia(createPinia())
})

describe('Starter category chip counts', () => {
  it('states each category supply count on the default setup', () => {
    const wrapper = mount(Starter)
    expectChipsMatch(wrapper, 'en')
  })

  it('rescounts the chips when a difficulty is selected', async () => {
    const wrapper = mount(Starter)

    const hard = wrapper.findAll('.seg-difficulty button').find((b) => b.text() === 'Hard')
    expect(hard).toBeDefined()
    await hard!.trigger('click')

    expectChipsMatch(wrapper, 'en', 3)
  })

  it('rescounts and localizes the chips after a language switch', async () => {
    const wrapper = mount(Starter)

    const fr = wrapper.findAll('.seg button').find((b) => b.text() === 'Français')
    expect(fr).toBeDefined()
    await fr!.trigger('click')

    expectChipsMatch(wrapper, 'fr')
  })

  it('counts a freshly loaded custom bank through the bankEpoch nudge', async () => {
    const store = useGameStore()
    const wrapper = mount(Starter)
    await wrapper.find('button.custom-fold').trigger('click')

    const deck = JSON.stringify([
      {
        id: 'cnt-1001',
        question: 'What is 2+2?',
        correct_answer: '4',
        incorrect_answers: ['3', '5', '22', 'a fish'],
        explanation: 'Basic arithmetic.',
      },
      {
        id: 'cnt-1002',
        question: 'Capital of France?',
        correct_answer: 'Paris',
        incorrect_answers: ['Lyon', 'Marseille', 'Rome', 'a croissant'],
        explanation: 'Well-known geography.',
      },
    ])
    await wrapper.find('textarea').setValue(deck)
    await wrapper.find('button.custom-load').trigger('click')

    // The custom chip appears with the loaded bank's real count, and the
    // bundled chips are still counted from the same pool.
    const chips = categoryChipTexts(wrapper)
    expect(chips).toContain('Custom (2)')
    expect(store.setup.categories).toEqual(['custom'])

    // The count label tracks the draw preset: the deck presets lang 'en',
    // so the english counts remain on the other chips.
    expectChipsMatch(wrapper, 'en')
  })

  it('categoryCounts registers a custom bank only while it is set', () => {
    expect(categoryCounts('en')['custom']).toBeUndefined()

    const unitQuestion: Question = {
      id: 'cnt-2001',
      lang: 'en',
      category: 'custom',
      difficulty: 1,
      question: 'What is 3+3?',
      correct_answer: '6',
      incorrect_answers: ['3', '9', '33', 'a seagull'],
      explanation: 'Basic arithmetic.',
      source_url: null,
      as_of: null,
      origin: 'human',
      reviewed: true,
    }
    setCustomBank([unitQuestion], 'unit deck')
    expect(categoryCounts('en')['custom']).toBe(1)
    expect(categoryCounts('en', 2)['custom']).toBeUndefined() // difficulty filters too

    setCustomBank([])
    expect(categoryCounts('en')['custom']).toBeUndefined()
  })
})
