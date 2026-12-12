// Starter custom-deck loader (#11): paste or upload a questions JSON without
// hosting it. Covers the happy paths (paste, file, named bank), the error
// paths (invalid JSON, non-array deck, all questions dropped, partial drops),
// the reactivity nudge that refreshes the category chips, the cleanup
// when a failed load follows a successful one, and the folded-by-default
// presentation below the Start button (owner request, issue: backlog fold).
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import Starter from './components/Starter.vue'
import { customBankName, getCustomBank, setCustomBank } from './customBank'
import { useGameStore } from './store/store'
import { customLoadedStatus, setLocale, t } from './locales'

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

const validDeck = JSON.stringify([
  {
    id: 'demo-0001',
    question: 'What is 2+2?',
    correct_answer: '4',
    incorrect_answers: ['3', '5', '22', 'a fish'],
    explanation: 'Basic arithmetic.',
  },
  {
    id: 'demo-0002',
    question: 'Capital of France?',
    correct_answer: 'Paris',
    incorrect_answers: ['Lyon', 'Marseille', 'Rome', 'a croissant'],
    explanation: 'Well-known geography.',
  },
])

function chipTexts(wrapper: ReturnType<typeof mount<typeof Starter>>): string[] {
  return wrapper.findAll('.chips button').map((b) => b.text())
}

// The loader is folded by default; every interaction expands it first
async function expandCustomDeck(wrapper: ReturnType<typeof mount<typeof Starter>>) {
  await wrapper.find('button.custom-fold').trigger('click')
}

beforeEach(() => {
  storage.clear()
  setLocale('en')
  setCustomBank([])
  setActivePinia(createPinia())
})

describe('Starter custom deck loader', () => {
  it('folds the loader by default and reveals it from the toggle below Start', async () => {
    const wrapper = mount(Starter)

    // Folded: no loader controls in the DOM, toggle collapsed
    expect(wrapper.find('textarea').exists()).toBe(false)
    expect(wrapper.find('.custom-file').exists()).toBe(false)
    const toggle = wrapper.find('button.custom-fold')
    expect(toggle.attributes('aria-expanded')).toBe('false')
    expect(toggle.attributes('aria-controls')).toBe('custom-deck-panel')
    expect(toggle.text()).toBe(t('starter.customDeck'))

    // The toggle sits below the Start button in DOM order
    const buttons = wrapper.findAll('button')
    const startIdx = buttons.findIndex((b) => b.classes().includes('start'))
    const foldIdx = buttons.findIndex((b) => b.classes().includes('custom-fold'))
    expect(startIdx).toBeGreaterThanOrEqual(0)
    expect(foldIdx).toBeGreaterThan(startIdx)

    // Expanding reveals the unchanged loader and flips the state
    await expandCustomDeck(wrapper)
    expect(toggle.attributes('aria-expanded')).toBe('true')
    expect(wrapper.find('textarea').exists()).toBe(true)
    expect(wrapper.find('.custom-file').exists()).toBe(true)
    expect(wrapper.find('button.custom-load').attributes('disabled')).toBeDefined()
  })

  it('keeps in-progress paste text across a fold/unfold cycle', async () => {
    const wrapper = mount(Starter)

    await expandCustomDeck(wrapper)
    await wrapper.find('textarea').setValue(validDeck)
    await expandCustomDeck(wrapper) // fold again
    await expandCustomDeck(wrapper) // expand once more

    expect((wrapper.find('textarea').element as HTMLTextAreaElement).value).toBe(validDeck)
  })

  it('loads a pasted deck, presets the setup, and draws only from it', async () => {
    const store = useGameStore()
    const wrapper = mount(Starter)
    await expandCustomDeck(wrapper)

    await wrapper.find('textarea').setValue(validDeck)
    await wrapper.find('button.custom-load').trigger('click')

    const status = wrapper.find('.custom-status')
    expect(status.classes()).toContain('ok')
    expect(status.text()).toBe(customLoadedStatus(2))
    expect(store.setup.categories).toEqual(['custom'])
    expect(store.setup.count).toBe(2) // preset caps at the deck size
    expect(store.setup.lang).toBe('en')

    store.startGame()
    expect(store.questions).toHaveLength(2)
    expect(store.questions.every((q) => q.category === 'custom')).toBe(true)
  })

  it('loads an uploaded file and names the bank after it', async () => {
    const store = useGameStore()
    const wrapper = mount(Starter)
    await expandCustomDeck(wrapper)

    const input = wrapper.find('input[type="file"]')
    // Minimal File stand-in: jsdom's File lacks Blob.text(), but the handler
    // only needs name + text() (both present on real browsers' File objects)
    const file = { name: 'handout.json', text: async () => validDeck } as unknown as File
    Object.defineProperty(input.element, 'files', { value: [file], configurable: true })
    await input.trigger('change')
    await flushPromises()

    expect(customBankName()).toBe('handout')
    expect(wrapper.find('.custom-status').classes()).toContain('ok')
    expect(store.setup.categories).toEqual(['custom'])
    expect(chipTexts(wrapper)).toContain('Custom: handout')
  })

  it('refreshes the category chips after a paste (custom bank is outside pinia)', async () => {
    const wrapper = mount(Starter)
    await expandCustomDeck(wrapper)
    expect(chipTexts(wrapper)).not.toContain('Custom')

    await wrapper.find('textarea').setValue(validDeck)
    await wrapper.find('button.custom-load').trigger('click')

    expect(chipTexts(wrapper)).toContain('Custom')
  })

  it('rejects invalid JSON with a readable message and loads nothing', async () => {
    const store = useGameStore()
    const wrapper = mount(Starter)
    await expandCustomDeck(wrapper)

    await wrapper.find('textarea').setValue('{not json')
    await wrapper.find('button.custom-load').trigger('click')

    const status = wrapper.find('.custom-status')
    expect(status.classes()).toContain('bad')
    expect(status.text()).toBe(t('starter.customFailed'))
    expect(wrapper.find('.custom-errors').text()).toContain('not valid JSON')
    expect(getCustomBank()).toHaveLength(0)
    expect(store.setup.categories).toEqual([])
  })

  it('rejects a JSON object that is not an array', async () => {
    const wrapper = mount(Starter)
    await expandCustomDeck(wrapper)

    await wrapper.find('textarea').setValue('{"question": "lone object"}')
    await wrapper.find('button.custom-load').trigger('click')

    expect(wrapper.find('.custom-status').classes()).toContain('bad')
    expect(wrapper.find('.custom-errors').text()).toContain('must be an array')
    expect(getCustomBank()).toHaveLength(0)
  })

  it('drops invalid questions but keeps the playable ones, with both messages', async () => {
    const deck = JSON.stringify([
      { broken: true },
      JSON.parse(validDeck)[0],
    ])
    const wrapper = mount(Starter)
    await expandCustomDeck(wrapper)

    await wrapper.find('textarea').setValue(deck)
    await wrapper.find('button.custom-load').trigger('click')

    expect(wrapper.find('.custom-status').classes()).toContain('ok')
    expect(wrapper.find('.custom-status').text()).toBe(customLoadedStatus(1))
    expect(wrapper.find('.custom-status').text()).toContain('1 question')
    // normalizeCustomBank reports by array index (0-based)
    expect(wrapper.find('.custom-errors').text()).toContain('question 0')
    expect(getCustomBank()).toHaveLength(1)
  })

  it('clears a previously loaded deck when a later load fails', async () => {
    const store = useGameStore()
    const wrapper = mount(Starter)
    await expandCustomDeck(wrapper)

    await wrapper.find('textarea').setValue(validDeck)
    await wrapper.find('button.custom-load').trigger('click')
    expect(getCustomBank()).toHaveLength(2)

    await wrapper.find('textarea').setValue('[not json]')
    await wrapper.find('button.custom-load').trigger('click')

    expect(wrapper.find('.custom-status').classes()).toContain('bad')
    expect(getCustomBank()).toHaveLength(0)
    expect(store.setup.categories).toEqual([])
    expect(chipTexts(wrapper)).not.toContain('Custom')
  })

  it('restores the full pre-deck setup (lang and count included) when a later load fails (#40)', async () => {
    const store = useGameStore()
    // The player's own setup before any deck: en, count 20, no categories.
    store.setSetup({ lang: 'en', count: 20 })
    const wrapper = mount(Starter)
    await expandCustomDeck(wrapper)

    const frDeck = JSON.stringify([
      {
        id: 'fr-0001',
        lang: 'fr',
        question: 'Capitale de la France ?',
        correct_answer: 'Paris',
        incorrect_answers: ['Lyon', 'Marseille', 'Rome', 'un croissant'],
        explanation: 'Géographie bien connue.',
      },
      {
        id: 'fr-0002',
        lang: 'fr',
        question: 'Combien font deux et deux ?',
        correct_answer: '4',
        incorrect_answers: ['3', '5', '22', 'un poisson'],
        explanation: 'Arithmétique de base.',
      },
    ])
    await wrapper.find('textarea').setValue(frDeck)
    await wrapper.find('button.custom-load').trigger('click')
    expect(store.setup.lang).toBe('fr')
    expect(store.setup.count).toBe(2) // deck preset applied

    await wrapper.find('textarea').setValue('[not json]')
    await wrapper.find('button.custom-load').trigger('click')

    // The old cleanup only reset categories, leaving lang 'fr' and count 2
    // in place; the full pre-deck setup must come back.
    expect(store.setup.lang).toBe('en')
    expect(store.setup.count).toBe(20)
    expect(store.setup.categories).toEqual([])
    expect(chipTexts(wrapper)).not.toContain('Custom')
  })

  it('rejects an oversized deck file before reading it (#40)', async () => {
    const wrapper = mount(Starter)
    await expandCustomDeck(wrapper)
    const input = wrapper.find('input[type="file"]')
    let read = false
    const file = {
      name: 'huge.json',
      size: 5 * 1024 * 1024 + 1, // one byte over BANK_MAX_BYTES
      text: async () => {
        read = true
        return validDeck
      },
    } as unknown as File
    Object.defineProperty(input.element, 'files', { value: [file], configurable: true })
    await input.trigger('change')
    await flushPromises()

    expect(read).toBe(false) // size cap short-circuits before text()
    expect(wrapper.find('.custom-status').classes()).toContain('bad')
    expect(wrapper.find('.custom-errors').text()).toContain('too large')
    expect((input.element as HTMLInputElement).value).toBe('')
  })

  it('reports a failed file read and still resets the input (#40)', async () => {
    const store = useGameStore()
    const wrapper = mount(Starter)
    await expandCustomDeck(wrapper)
    const input = wrapper.find('input[type="file"]')
    const file = {
      name: 'broken.json',
      size: 10,
      text: async () => {
        throw new Error('read failed')
      },
    } as unknown as File
    Object.defineProperty(input.element, 'files', { value: [file], configurable: true })
    await input.trigger('change')
    await flushPromises()

    expect(wrapper.find('.custom-status').classes()).toContain('bad')
    expect(wrapper.find('.custom-errors').text()).toContain('read failed')
    expect(getCustomBank()).toHaveLength(0)
    expect((input.element as HTMLInputElement).value).toBe('') // finally reset
  })

  it('disables the load button while the paste box is empty', async () => {
    const wrapper = mount(Starter)
    await expandCustomDeck(wrapper)
    expect(wrapper.find('button.custom-load').attributes('disabled')).toBeDefined()
  })
})
