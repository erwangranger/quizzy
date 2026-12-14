// The represented category default (UX review t_d722a575): the Starter's
// grammar shows every control's active value (Language=English, Players=1,
// Difficulty=Any, Count=10), but the category row used to render ten
// unselected chips with no represented default, so nothing told the player
// that an untouched row plays every category. The All categories chip now
// leads the row, .on exactly when setup.categories is empty (the state the
// draw filter already treats as "every category"), and every way back to
// that state (tapping All, deselecting the last picked category, switching
// language) lands visibly on it.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { enableAutoUnmount, flushPromises, mount, type DOMWrapper, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import Starter from './components/Starter.vue'
import { useGameStore } from './store/store'
import { categoryLabel, setLocale, t } from './locales'
import { setCustomBank } from './customBank'
import { loadAllQuestions } from './questions/questionBank'
import type { Category, Difficulty } from './questions/schema'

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

function allChip(wrapper: VueWrapper): DOMWrapper<HTMLButtonElement> {
  return wrapper.find<HTMLButtonElement>('.chips:not(.shipped-banks) button.all-categories')
}

// The per-category chips of the row (the All chip excluded), in render order
function categoryChips(wrapper: VueWrapper): DOMWrapper<HTMLButtonElement>[] {
  return wrapper
    .findAll<HTMLButtonElement>('.chips:not(.shipped-banks) button')
    .filter((b) => !b.classes().includes('all-categories'))
}

function chipByLabel(wrapper: VueWrapper, category: Category): DOMWrapper<HTMLButtonElement> {
  const chip = categoryChips(wrapper).find((b) => b.text().startsWith(categoryLabel(category)))
  expect(chip, `a chip for ${category}`).toBeDefined()
  return chip!
}

// Independent expectation for the All chip's "(N)": the whole active pool
// under the draw filter (lang + optional difficulty), summed across every
// category — computed from loadAllQuestions() directly, not from
// categoryCounts, so the assertion tests the wiring rather than restating
// the implementation. An empty selection draws this entire pool
// (drawQuestions: categories.length === 0 matches everything).
function expectedPoolTotal(lang: 'en' | 'fr', difficulty?: Difficulty): number {
  let total = 0
  for (const q of loadAllQuestions()) {
    if (q.lang !== lang) continue
    if (difficulty !== undefined && q.difficulty !== difficulty) continue
    total += 1
  }
  return total
}

beforeEach(() => {
  storage.clear()
  setLocale('en')
  setCustomBank([])
  setActivePinia(createPinia())
})

describe('Starter All categories chip', () => {
  it('represents the default on load: All is on, no category chip is', () => {
    const store = useGameStore()
    const wrapper = mount(Starter)

    expect(store.setup.categories).toEqual([])
    const chip = allChip(wrapper)
    expect(chip.exists()).toBe(true)
    expect(chip.classes()).toContain('on')
    expect(chip.attributes('aria-pressed')).toBe('true')
    expect(chip.text()).toBe(`All Categories (${expectedPoolTotal('en')})`)

    for (const category of categoryChips(wrapper)) {
      expect(category.classes(), category.text()).not.toContain('on')
      expect(category.attributes('aria-pressed')).toBe('false')
    }
  })

  it('selecting a category deselects All; deselecting the last category returns it', async () => {
    const store = useGameStore()
    const wrapper = mount(Starter)
    const geography = chipByLabel(wrapper, 'geography')

    await geography.trigger('click')
    expect(store.setup.categories).toEqual(['geography'])
    expect(geography.classes()).toContain('on')
    expect(geography.attributes('aria-pressed')).toBe('true')
    expect(allChip(wrapper).classes()).not.toContain('on')
    expect(allChip(wrapper).attributes('aria-pressed')).toBe('false')

    await geography.trigger('click')
    expect(store.setup.categories).toEqual([])
    expect(allChip(wrapper).classes()).toContain('on')
    expect(allChip(wrapper).attributes('aria-pressed')).toBe('true')
  })

  it('keeps multi-select while any category is picked, and All clears the row', async () => {
    const store = useGameStore()
    const wrapper = mount(Starter)
    const geography = chipByLabel(wrapper, 'geography')
    const history = chipByLabel(wrapper, 'history')

    await geography.trigger('click')
    await history.trigger('click')
    expect(store.setup.categories).toEqual(['geography', 'history'])
    expect(allChip(wrapper).attributes('aria-pressed')).toBe('false')

    await allChip(wrapper).trigger('click')
    expect(store.setup.categories).toEqual([])
    expect(geography.classes()).not.toContain('on')
    expect(history.classes()).not.toContain('on')
    expect(allChip(wrapper).classes()).toContain('on')
    expect(allChip(wrapper).attributes('aria-pressed')).toBe('true')
  })

  it('resums the All count under a difficulty filter', async () => {
    const wrapper = mount(Starter)

    const hard = wrapper.findAll('.seg-difficulty button').find((b) => b.text() === 'Hard')
    expect(hard).toBeDefined()
    await hard!.trigger('click')

    expect(allChip(wrapper).text()).toBe(`All Categories (${expectedPoolTotal('en', 3)})`)
  })

  it('localizes the All chip and stays the default across a language switch', async () => {
    const store = useGameStore()
    const wrapper = mount(Starter)

    // Pick a category first: the switch to fr resets the selection (existing
    // store behavior), and the row must land visibly back on All, in French.
    await chipByLabel(wrapper, 'geography').trigger('click')
    expect(allChip(wrapper).attributes('aria-pressed')).toBe('false')

    const fr = wrapper.findAll('.seg button').find((b) => b.text() === 'Français')
    expect(fr).toBeDefined()
    await fr!.trigger('click')

    expect(store.setup.categories).toEqual([])
    expect(allChip(wrapper).classes()).toContain('on')
    expect(allChip(wrapper).attributes('aria-pressed')).toBe('true')
    expect(allChip(wrapper).text()).toBe(`Toutes les catégories (${expectedPoolTotal('fr')})`)
    expect(t('starter.allCategories')).toBe('Toutes les catégories')
  })

  it('shows a custom-deck preset as not-All (the load picks its own category)', async () => {
    const store = useGameStore()
    const wrapper = mount(Starter)
    await wrapper.find('button.custom-fold').trigger('click')

    const deck = JSON.stringify([
      {
        id: 'all-0001',
        question: 'What is 2+2?',
        correct_answer: '4',
        incorrect_answers: ['3', '5', '22', 'a fish'],
        explanation: 'Basic arithmetic.',
      },
      {
        id: 'all-0002',
        question: 'Capital of France?',
        correct_answer: 'Paris',
        incorrect_answers: ['Lyon', 'Marseille', 'Rome', 'a croissant'],
        explanation: 'Well-known geography.',
      },
    ])
    await wrapper.find('textarea').setValue(deck)
    await wrapper.find('button.custom-load').trigger('click')
    await flushPromises()

    expect(store.setup.categories).toEqual(['custom'])
    expect(allChip(wrapper).classes()).not.toContain('on')
    expect(allChip(wrapper).attributes('aria-pressed')).toBe('false')
  })
})
