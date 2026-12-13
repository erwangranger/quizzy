// Host pack, game length: the quizmaster mode adds 30 and 40 question games
// for hosted quiz nights, offered ONLY where the current selection's pool
// can fill them (the issue #147 promise "a chip never draws fewer" extended
// to the longer games). Solo and pass-and-play keep the base [5,10,15,20]
// list, and a count that stops being offered is clamped instead of silently
// promising a game the UI no longer shows.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import Starter from './components/Starter.vue'
import { useGameStore } from './store/store'
import { setLocale } from './locales'
import { setCustomBank } from './customBank'
import { loadAllQuestions } from './questions/questionBank'
import type { Question } from './questions/schema'

enableAutoUnmount(afterEach)

const storage = new Map<string, string>()
const localStorageMock = {
  getItem: (key: string) => storage.get(key) ?? null,
  setItem: (key: string, value: string) => void storage.set(key, value),
  removeItem: (key: string) => void storage.delete(key),
  clear: () => void storage.clear(),
}
Object.defineProperty(window, 'localStorage', { value: localStorageMock })

// The count chips live in the segmented group labelled with the
// questionCount key; buttons render in offered order.
function countChipTexts(wrapper: ReturnType<typeof mount<typeof Starter>>): string[] {
  return wrapper
    .find('[aria-label="Number of Questions"]')
    .findAll('button')
    .map((b) => b.text())
}

async function clickCountChip(wrapper: ReturnType<typeof mount<typeof Starter>>, n: number) {
  const chip = wrapper
    .find('[aria-label="Number of Questions"]')
    .findAll('button')
    .find((b) => b.text() === String(n))
  expect(chip, `count chip ${n} should be rendered`).toBeDefined()
  await chip!.trigger('click')
}

// A custom bank of exactly n English questions (all easy): the 'custom'
// chip is exempt from the full-pool visibility gate, so selecting it gives
// every test an exact, controllable supply.
function bankOf(n: number): Question[] {
  const base = loadAllQuestions()[0]
  return Array.from({ length: n }, (_, i) => ({
    ...base,
    id: `gl-bank-${n}-${i}`,
    lang: 'en' as const,
    category: 'custom' as const,
    difficulty: 1 as const,
    question: `Bank ask ${n}-${i}?`,
  }))
}

async function mountQuizmasterWithBank(n: number) {
  setCustomBank(bankOf(n))
  const store = useGameStore()
  store.setSetup({ players: 2 })
  store.setMultiplayerMode('quizmaster')
  store.setSetup({ categories: ['custom'] })
  store.noteBankChanged()
  const wrapper = mount(Starter)
  await nextTick()
  return { wrapper, store }
}

describe('Starter game length (host pack)', () => {
  beforeEach(() => {
    storage.clear()
    setLocale('en')
    setCustomBank([])
    setActivePinia(createPinia())
  })

  it('offers 30 and 40 in quizmaster mode over the shipped pools', async () => {
    setCustomBank([])
    const store = useGameStore()
    store.setSetup({ players: 2 })
    store.setMultiplayerMode('quizmaster')
    const wrapper = mount(Starter)
    await nextTick()
    expect(countChipTexts(wrapper)).toEqual(['5', '10', '15', '20', '30', '40'])
    await clickCountChip(wrapper, 40)
    expect(store.setup.count).toBe(40)
    await clickCountChip(wrapper, 30)
    expect(store.setup.count).toBe(30)
  })

  it('keeps the base list in solo mode', async () => {
    const store = useGameStore()
    store.setSetup({ players: 1 })
    const wrapper = mount(Starter)
    await nextTick()
    expect(countChipTexts(wrapper)).toEqual(['5', '10', '15', '20'])
    expect(store.setup.count).toBe(10)
  })

  it('keeps the base list in pass-and-play', async () => {
    const store = useGameStore()
    store.setSetup({ players: 2 })
    const wrapper = mount(Starter)
    await nextTick()
    expect(store.mode).toBe('pass-and-play')
    expect(countChipTexts(wrapper)).toEqual(['5', '10', '15', '20'])
  })

  it('hides 30/40 when the selected pool cannot fill them', async () => {
    const { wrapper } = await mountQuizmasterWithBank(25)
    expect(countChipTexts(wrapper)).toEqual(['5', '10', '15', '20'])
  })

  it('offers 30 but not 40 for a pool of 35', async () => {
    const { wrapper } = await mountQuizmasterWithBank(35)
    expect(countChipTexts(wrapper)).toEqual(['5', '10', '15', '20', '30'])
  })

  it('offers both for a pool of 45', async () => {
    const { wrapper } = await mountQuizmasterWithBank(45)
    expect(countChipTexts(wrapper)).toEqual(['5', '10', '15', '20', '30', '40'])
  })

  it('clamps the selected count when pass-and-play drops the long games', async () => {
    const { wrapper, store } = await mountQuizmasterWithBank(45)
    await clickCountChip(wrapper, 40)
    expect(store.setup.count).toBe(40)
    // Back to a shared-phone mode at the 4-player cap: the count row loses
    // 30/40, so the silent 40-question promise must go too.
    await wrapper
      .find('[aria-label="Players"]')
      .findAll('button')
      .find((b) => b.text() === '4')!
      .trigger('click')
    const passPlay = wrapper
      .find('[aria-label="Multiplayer Mode"]')
      .findAll('button')
      .find((b) => b.text() === 'Pass and Play')
    await passPlay!.trigger('click')
    await nextTick()
    expect(store.mode).toBe('pass-and-play')
    expect(countChipTexts(wrapper)).toEqual(['5', '10', '15', '20'])
    expect(store.setup.count).toBe(20)
  })

  it('clamps the selected count when a difficulty empties the long games', async () => {
    const { wrapper, store } = await mountQuizmasterWithBank(45)
    await clickCountChip(wrapper, 40)
    expect(store.setup.count).toBe(40)
    // The bank is all difficulty 1: hard filters the supply to zero, so
    // 30/40 vanish and the count falls back to the largest base count.
    await wrapper
      .find('[aria-label="Difficulty"]')
      .findAll('button')
      .find((b) => b.text() === 'Hard')!
      .trigger('click')
    await nextTick()
    expect(countChipTexts(wrapper)).toEqual(['5', '10', '15', '20'])
    expect(store.setup.count).toBe(20)
  })
})
