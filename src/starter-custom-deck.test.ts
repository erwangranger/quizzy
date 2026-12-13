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
import About from './components/About.vue'
import { customBankName, getCustomBank, setCustomBank } from './customBank'
import { useGameStore } from './store/store'
import { customLoadedStatus, setLocale, t } from './locales'
import { customQuizzes } from './shippedBanks'
import { resetBankCounts } from './bankCounts'
import { bundledQuestions } from './questions/bundled'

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
  resetBankCounts()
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
    expect(chipTexts(wrapper)).toContain('Custom: handout (2)')
  })

  it('refreshes the category chips after a paste (custom bank is outside pinia)', async () => {
    const wrapper = mount(Starter)
    await expandCustomDeck(wrapper)
    expect(chipTexts(wrapper)).not.toContain('Custom')

    await wrapper.find('textarea').setValue(validDeck)
    await wrapper.find('button.custom-load').trigger('click')

    expect(chipTexts(wrapper)).toContain('Custom (2)')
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

  it('reports a valid but empty bank as Loaded 0 questions, not a failure (#93)', async () => {
    const wrapper = mount(Starter)
    await expandCustomDeck(wrapper)

    await wrapper.find('textarea').setValue('[]')
    await wrapper.find('button.custom-load').trigger('click')

    const status = wrapper.find('.custom-status')
    // The truthful count, not the generic "No questions loaded"
    expect(status.text()).toBe(customLoadedStatus(0))
    expect(status.text()).toContain('0 questions')
    expect(getCustomBank()).toHaveLength(0)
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

// Shipped banks (Custom section): the pre-made banks render as chips above
// the bring-your-own loader and load in place through the same ?bank=
// plumbing the bootstrap uses (loadCustomBankParam on a synthesized href).
// The fetch mock follows customBank.test.ts's installation pattern.
describe('Starter shipped-bank section', () => {
  // A valid 2-question bank with asks that collide with no bundled question
  // (the #44 cross-pool gate would drop colliding items before any assertion)
  const shippedBank = JSON.stringify([
    {
      id: 'ship-0001',
      question: 'Which river flows through the Gaspé Peninsula?',
      correct_answer: 'Saint Lawrence River',
      incorrect_answers: ['Ottawa River', 'Hudson River', 'Richelieu River', 'A very wide creek'],
      explanation: 'Montreal sits on an island at the confluence of the Saint Lawrence and Ottawa rivers.',
    },
    {
      id: 'ship-0002',
      question: 'Which province contains the Gaspé Peninsula?',
      correct_answer: 'Quebec',
      incorrect_answers: ['Ontario', 'New Brunswick', 'Nova Scotia', 'A maritime legend'],
      explanation: 'The Gaspé Peninsula juts into the Gulf of St. Lawrence from Quebec.',
    },
  ])

  function installFetch(impl: (url: string, init?: { signal?: AbortSignal }) => Promise<Response>): typeof window.fetch {
    const original = window.fetch
    Object.defineProperty(window, 'fetch', { configurable: true, value: impl })
    return original
  }

  function restoreFetch(original: typeof window.fetch): void {
    Object.defineProperty(window, 'fetch', { configurable: true, value: original })
  }

  it('expands to the shipped banks first, then the bring-your-own loader, in DOM order', async () => {
    const wrapper = mount(Starter)
    expect(wrapper.find('.shipped-banks').exists()).toBe(false) // folded

    await expandCustomDeck(wrapper)
    const panel = wrapper.find('#custom-deck-panel')
    const kids = Array.from(panel.element.children).map((el) => el.className || el.tagName.toLowerCase())
    expect(kids).toEqual(['custom-lead', 'chips shipped-banks', 'custom-lead', 'custom-file', 'textarea', 'custom-load'])

    const names = wrapper.findAll('.shipped-banks button').map((b) => b.text())
    expect(names).toEqual(customQuizzes.map((q) => q.name))
    const leads = wrapper.findAll('.custom-lead').map((p) => p.text())
    expect(leads).toEqual([t('starter.customShipped'), t('starter.customOwn')])
  })

  it('renders the same bank set as the About panel, in the same order', async () => {
    const wrapper = mount(Starter)
    await expandCustomDeck(wrapper)
    const about = mount(About, { global: { plugins: [createPinia()] } })

    const shipped = wrapper.findAll('.shipped-banks button').map((b) => b.text())
    const aboutLinks = about.findAll('.quizzes-list a')
    expect(shipped).toHaveLength(customQuizzes.length)
    expect(shipped).toEqual(aboutLinks.map((a) => a.text()))
    // About keeps its plain ?bank= anchors over the same shared array
    aboutLinks.forEach((a, i) => {
      expect((a.element as HTMLAnchorElement).getAttribute('href')).toContain(`?bank=${customQuizzes[i].file}`)
    })
  })

  it('loads a shipped bank in place on click: same fetch chain, naming, preset, ok status', async () => {
    const store = useGameStore()
    const wrapper = mount(Starter)
    await expandCustomDeck(wrapper)

    let fetched: string | null = null
    const original = installFetch((url) => {
      fetched = url
      return Promise.resolve(new Response(shippedBank))
    })
    try {
      await wrapper.findAll('.shipped-banks button')[0].trigger('click') // Canada sample
      await flushPromises()
    } finally {
      restoreFetch(original)
    }

    // No navigation: the panel (and its state) is still on the page
    expect(wrapper.find('#custom-deck-panel').exists()).toBe(true)
    expect(fetched).toBe('sample-bank.json') // the ?bank= param, fetched exactly like the bootstrap
    const status = wrapper.find('.custom-status')
    expect(status.classes()).toContain('ok')
    expect(status.text()).toBe(customLoadedStatus(2))
    expect(customBankName()).toBe('sample-bank')
    expect(chipTexts(wrapper)).toContain('Custom: sample-bank (2)')
    expect(store.setup.categories).toEqual(['custom'])
    expect(store.setup.lang).toBe('en')
    expect(store.setup.count).toBe(2)
  })

  it("shows each shipped bank's real count on its chip, computed from the served file (#93)", async () => {
    const store = useGameStore()
    const wrapper = mount(Starter)

    // The mock serves the same 2-question bank for every launcher file, so
    // the fold's count fetch AND the later bank load both read it.
    const original = installFetch((url) => {
      void url
      return Promise.resolve(new Response(shippedBank))
    })
    try {
      // Expanding the fold kicks the count fetch (lazy: no fetch before this)
      await expandCustomDeck(wrapper)
      await flushPromises()

      const chip = wrapper.findAll('.shipped-banks button')[0]
      expect(chip.text()).toBe('Canada sample (2)')

      // The bank still loads through the same plumbing the count computed
      await chip.trigger('click')
      await flushPromises()
    } finally {
      restoreFetch(original)
    }

    expect(wrapper.find('.custom-status').text()).toBe(customLoadedStatus(2))
    expect(customBankName()).toBe('sample-bank')
    expect(store.setup.categories).toEqual(['custom'])
  })

  it('shows the busy state while the bank fetches and refuses concurrent loads', async () => {
    const wrapper = mount(Starter)
    await expandCustomDeck(wrapper)
    await wrapper.find('textarea').setValue(validDeck) // load button otherwise enabled

    let resolveFetch!: (r: Response) => void
    let calls = 0
    const original = installFetch(() => {
      calls++
      return new Promise<Response>((resolve) => {
        resolveFetch = resolve
      })
    })
    try {
      await wrapper.findAll('.shipped-banks button')[0].trigger('click')
      await flushPromises()

      const status = wrapper.find('.custom-status')
      expect(status.text()).toBe(t('starter.customLoading'))
      expect(status.classes()).not.toContain('ok')
      expect(status.classes()).not.toContain('bad')
      for (const chip of wrapper.findAll('.shipped-banks button')) {
        expect(chip.attributes('disabled')).toBeDefined()
      }
      expect(wrapper.find('button.custom-load').attributes('disabled')).toBeDefined()

      // A second shipped-bank click during the fetch is a no-op
      await wrapper.findAll('.shipped-banks button')[1].trigger('click')
      await flushPromises()
      expect(calls).toBe(1)

      resolveFetch(new Response(shippedBank))
      await flushPromises()
    } finally {
      restoreFetch(original)
    }

    expect(wrapper.find('.custom-status').classes()).toContain('ok')
    for (const chip of wrapper.findAll('.shipped-banks button')) {
      expect(chip.attributes('disabled')).toBeUndefined()
    }
    expect(wrapper.find('button.custom-load').attributes('disabled')).toBeUndefined()
  })

  it('reports a failed shipped-bank fetch through the shared error path', async () => {
    const store = useGameStore()
    const wrapper = mount(Starter)
    await expandCustomDeck(wrapper)

    const original = installFetch(() => Promise.resolve(new Response('nope', { status: 404 })))
    try {
      await wrapper.findAll('.shipped-banks button')[0].trigger('click')
      await flushPromises()
    } finally {
      restoreFetch(original)
    }

    const status = wrapper.find('.custom-status')
    expect(status.classes()).toContain('bad')
    expect(status.text()).toBe(t('starter.customFailed'))
    expect(wrapper.find('.custom-errors').text()).toContain('bank fetch failed')
    expect(wrapper.find('.custom-errors').text()).toContain('HTTP 404')
    expect(getCustomBank()).toHaveLength(0)
    expect(store.setup.categories).toEqual([]) // no preset applied
  })

  it('restores the full pre-deck setup when a shipped-bank load fails after a loaded deck (#40)', async () => {
    const store = useGameStore()
    store.setSetup({ lang: 'en', count: 20 })
    const wrapper = mount(Starter)
    await expandCustomDeck(wrapper)

    await wrapper.find('textarea').setValue(validDeck)
    await wrapper.find('button.custom-load').trigger('click')
    expect(getCustomBank()).toHaveLength(2)

    const original = installFetch(() => Promise.resolve(new Response('nope', { status: 404 })))
    try {
      await wrapper.findAll('.shipped-banks button')[0].trigger('click')
      await flushPromises()
    } finally {
      restoreFetch(original)
    }

    expect(wrapper.find('.custom-status').classes()).toContain('bad')
    expect(getCustomBank()).toHaveLength(0)
    expect(store.setup.lang).toBe('en')
    expect(store.setup.count).toBe(20)
    expect(store.setup.categories).toEqual([])
    expect(chipTexts(wrapper)).not.toContain('Custom')
  })

  it('ignores a file chosen while a bank fetch is in flight', async () => {
    const wrapper = mount(Starter)
    await expandCustomDeck(wrapper)

    let resolveFetch!: (r: Response) => void
    const original = installFetch(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve
        }),
    )
    let textRead = false
    try {
      await wrapper.findAll('.shipped-banks button')[0].trigger('click')
      await flushPromises()

      const input = wrapper.find('input[type="file"]')
      const file = {
        name: 'late.json',
        size: 10,
        text: async () => {
          textRead = true
          return validDeck
        },
      } as unknown as File
      Object.defineProperty(input.element, 'files', { value: [file], configurable: true })
      await input.trigger('change')
      await flushPromises()

      expect(textRead).toBe(false)
      expect((input.element as HTMLInputElement).value).toBe('')

      resolveFetch(new Response(shippedBank))
      await flushPromises()
    } finally {
      restoreFetch(original)
    }
    expect(getCustomBank()).toHaveLength(2) // the bank, not the late file
  })

  it('localizes the custom section in French', async () => {
    setLocale('fr')
    const wrapper = mount(Starter)
    await expandCustomDeck(wrapper)

    expect(wrapper.find('button.custom-fold').text()).toBe('Quiz personnalisés')
    const leads = wrapper.findAll('.custom-lead').map((p) => p.text())
    expect(leads).toEqual(["Quiz prêts à l'emploi", 'Votre propre quiz'])
    expect(wrapper.findAll('.shipped-banks button')).toHaveLength(customQuizzes.length)
    expect(wrapper.find('button.custom-load').text()).toBe('Charger le quiz')
  })
})

describe('About bank counts (#93)', () => {
  // A small valid bank with questions that collide with no bundled question
  const aboutBank = JSON.stringify([
    {
      id: 'about-0001',
      question: 'Which river flows through the Gaspé Peninsula?',
      correct_answer: 'Saint Lawrence River',
      incorrect_answers: ['Ottawa River', 'Hudson River', 'Richelieu River', 'A very wide creek'],
      explanation: 'Geography.',
    },
    {
      id: 'about-0002',
      question: 'What is the capital of Quebec?',
      correct_answer: 'Quebec',
      incorrect_answers: ['Ontario', 'New Brunswick', 'Nova Scotia', 'A maritime legend'],
      explanation: 'Geography.',
    },
  ])

  it("shows the default bank's true count in the version line and the launcher banks' counts in the list", async () => {
    const original = window.fetch
    Object.defineProperty(window, 'fetch', {
      configurable: true,
      value: () => Promise.resolve(new Response(aboutBank)),
    })
    try {
      const wrapper = mount(About)
      await flushPromises()

      // Default bank: computed from the bundled pool at render time, never a
      // constant (questionBank.test.ts pins the pool's exact size separately)
      const expected = bundledQuestions().length
      expect(expected).toBeGreaterThan(0)
      expect(wrapper.find('.version').text()).toContain(`${expected} questions`)

      // Launcher banks: same counts as the Starter chips, same fetch+normalize
      const links = wrapper.findAll('.quizzes-list a')
      expect(links).toHaveLength(customQuizzes.length)
      expect(links[0].text()).toBe('Canada sample (2)')
    } finally {
      Object.defineProperty(window, 'fetch', { configurable: true, value: original })
    }
  })

  it('falls back to bare bank names in the list when the count fetch fails', async () => {
    const original = window.fetch
    Object.defineProperty(window, 'fetch', {
      configurable: true,
      value: () => Promise.resolve(new Response('nope', { status: 404 })),
    })
    try {
      const wrapper = mount(About)
      await flushPromises()

      const links = wrapper.findAll('.quizzes-list a')
      expect(links[0].text()).toBe('Canada sample')
    } finally {
      Object.defineProperty(window, 'fetch', { configurable: true, value: original })
    }
  })
})
