// Regressions for the QA pass on v0.7.0: #23 (language persistence and
// <html lang>), #25 (reveal tally includes the points just earned) and
// #26 (Difficulty "Any" shown as selected by default).
import { beforeEach, describe, expect, it } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import App from './App.vue'
import Starter from './components/Starter.vue'
import { useGameStore, restoreLanguage } from './store/store'
import { activeLocale, setLocale } from './locales'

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

beforeEach(() => {
  storage.clear()
  setActivePinia(createPinia())
  setLocale('en')
})

describe('#26 difficulty default', () => {
  it('shows "Any" as the selected difficulty by default', () => {
    const wrapper = mount(Starter)
    const group = wrapper.find('.seg-row:has([aria-label]) .seg[aria-label="Difficulty"]')
    const buttons = group.findAll('button')
    expect(buttons.map((b) => b.attributes('aria-pressed'))).toEqual(['true', 'false', 'false', 'false'])
    expect(buttons[0].classes()).toContain('on')
  })
})

describe('#25 reveal tally', () => {
  it('includes the points just earned on the reveal screen', async () => {
    const store = useGameStore()
    await store.startGame()
    const wrapper = mount(App)
    const correct = store.questions[store.round].choices.find((c) => c.answer)!
    store.answer(correct)
    await flushPromises()
    expect(store.revealed).toBe(true)
    expect(wrapper.find('.tally').text()).toContain('1')
    expect(wrapper.find('.tally').text()).not.toMatch(/\b0\b/)
  })
})

describe('#23 language persistence', () => {
  it('stores the chosen language and restores it on load', () => {
    const store = useGameStore()
    store.setSetup({ lang: 'fr' })
    expect(storage.get('quizzy.lang')).toBe('fr')
    setLocale('en')
    setActivePinia(createPinia())
    restoreLanguage()
    expect(useGameStore().setup.lang).toBe('fr')
    expect(activeLocale.value).toBe('fr')
  })

  it('keeps <html lang> in step with the locale', () => {
    setLocale('fr')
    expect(document.documentElement.lang).toBe('fr')
    setLocale('en')
    expect(document.documentElement.lang).toBe('en')
  })
})
