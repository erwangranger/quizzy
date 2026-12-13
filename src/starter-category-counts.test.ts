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
import { t, categoryLabel, setLocale } from './locales'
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
// once the custom fold is open, so exclude that container here. The
// All-categories chip (t_d722a575) leads the row and is not a category.
function categoryChipTexts(wrapper: ReturnType<typeof mount<typeof Starter>>): string[] {
  return wrapper
    .findAll('.chips:not(.shipped-banks) button')
    .filter((b) => !b.classes().includes('all-categories'))
    .map((b) => b.text())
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

// The Starter's chip visibility gate (issue #147): a chip renders only when
// the category's FULL unfiltered per-language pool can fill the largest game
// offered in every mode: 20, the max of the BASE_COUNTS list (the host pack
// added quizmaster-only 30/40 chips, gated separately on the live selection
// pool). Restated here independently of the component, like the counts
// above; 'custom' is exempt exactly like in the component (player-loaded
// deck, never a silent short game because the load presets the count).
const CHIP_GATE = 20

function expectChipsMatch(wrapper: ReturnType<typeof mount<typeof Starter>>, lang: 'en' | 'fr', difficulty?: 1 | 2 | 3) {
  const fullPool = expectedCounts(lang)
  const filtered = expectedCounts(lang, difficulty)
  const gated = Object.keys(fullPool).filter(
    (category) => category === 'custom' || (fullPool[category as Category] ?? 0) >= CHIP_GATE,
  )
  const chips = categoryChipTexts(wrapper)
  // One chip per gated category, each labeled "Name (N)" with N equal to
  // the category's supply under this filter: visibility is gated by the
  // full pool, the label is not.
  expect(chips).toHaveLength(gated.length)
  for (const category of gated) {
    const n = filtered[category as Category]
    const label = categoryLabel(category as Category)
    expect(chips).toContain(n === undefined ? label : `${label} (${n})`)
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

// The visibility gate (issue #147): a chip is a surface that can fill the
// largest offered game from its full pool, so the fr course-materials worked
// example (6 questions) renders no chip at any difficulty, while real
// categories whose difficulty-filtered count dips below the gate stay.
describe('Starter chip pool gate', () => {
  async function switchToFrench(wrapper: ReturnType<typeof mount<typeof Starter>>) {
    const fr = wrapper.findAll('.seg button').find((b) => b.text() === 'Français')
    expect(fr).toBeDefined()
    await fr!.trigger('click')
  }

  // The language switch also switches the UI locale (setSetup calls
  // setLocale), so difficulty buttons are found through the active
  // dictionary, not hardcoded words.
  function difficultyButton(wrapper: ReturnType<typeof mount<typeof Starter>>, level: 1 | 2 | 3) {
    return wrapper
      .findAll('.seg-difficulty button')
      .find((b) => b.text() === t(`difficulty.${level}`))
  }

  it('renders no chip for fr course-materials: full pool 6 cannot fill a 20-question game', async () => {
    const wrapper = mount(Starter)
    await switchToFrench(wrapper)

    const label = categoryLabel('course-materials')
    const chips = categoryChipTexts(wrapper)
    expect(chips.some((chip) => chip.startsWith(label))).toBe(false)

    // The gate hides only pools too small for the largest game: every other
    // fr category (full pool 50+) stays.
    const fullPool = expectedCounts('fr')
    const gated = Object.keys(fullPool).filter(
      (category) => category !== 'custom' && (fullPool[category as Category] ?? 0) >= CHIP_GATE,
    )
    expect(gated.length).toBeGreaterThan(0)
    expect(chips).toHaveLength(gated.length)
  })

  it('renders no fr course-materials chip at any difficulty setting', async () => {
    const wrapper = mount(Starter)
    await switchToFrench(wrapper)
    const label = categoryLabel('course-materials')

    for (const level of [1, 2, 3] as const) {
      const button = difficultyButton(wrapper, level)
      expect(button).toBeDefined()
      await button!.trigger('click')
      expect(categoryChipTexts(wrapper).some((chip) => chip.startsWith(label))).toBe(false)
    }
  })

  it('renders a category whose full pool fills the largest game (fr music)', async () => {
    const wrapper = mount(Starter)
    await switchToFrench(wrapper)

    const fullPool = expectedCounts('fr')
    expect(fullPool.music).toBeGreaterThanOrEqual(CHIP_GATE)
    expect(categoryChipTexts(wrapper)).toContain(`${categoryLabel('music')} (${fullPool.music})`)
  })

  it('keeps a category whose filtered count dips below the gate (fr thin hard supply)', async () => {
    const wrapper = mount(Starter)
    await switchToFrench(wrapper)

    const hard = difficultyButton(wrapper, 3)
    expect(hard).toBeDefined()
    await hard!.trigger('click')

    // Find whichever fr category currently straddles the gate at hard: the
    // full pool fills the largest game while the hard-filtered supply cannot.
    // The pool grows batch by batch, so the straddling category changes (it
    // was fr music 12/50, later fr technology 14/51); the behavior under
    // test must not: the chip stays, labeled with the FILTERED count,
    // because only visibility is gated, never the label.
    const fullPool = expectedCounts('fr')
    const filtered = expectedCounts('fr', 3)
    const straddler = (Object.keys(fullPool) as Category[]).find(
      (category) =>
        category !== 'custom' &&
        (fullPool[category] ?? 0) >= CHIP_GATE &&
        (filtered[category] ?? 0) < CHIP_GATE,
    )
    if (!straddler) {
      // No category straddles the gate at hard in the shipped pool: the
      // edge case cannot be exercised from data. Assert the invariant that
      // replaced it (every visible chip stays visible at hard) and stop.
      const gated = (Object.keys(fullPool) as Category[]).filter(
        (category) => category !== 'custom' && (fullPool[category] ?? 0) >= CHIP_GATE,
      )
      for (const category of gated) {
        expect(categoryChipTexts(wrapper)).toContain(
          `${categoryLabel(category)} (${filtered[category] ?? 0})`,
        )
      }
      return
    }
    expect(categoryChipTexts(wrapper)).toContain(`${categoryLabel(straddler)} (${filtered[straddler]})`)
  })
})
