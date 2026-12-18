// Shareable deck links: encode a deck into ?bank=z.<...>, open it fresh,
// reject damaged links with a visible gate, warn on long links, copy with feedback.
import { CompressionStream, DecompressionStream } from 'node:stream/web'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import Starter from './components/Starter.vue'
import {
  COMPRESSED_PREFIX,
  decodeInlineBank,
  encodeInlineBank,
  gateForBank,
  isSafeRelativeBankPath,
  loadCustomBankParam,
  setCustomBank,
} from './customBank'
import { LINK_WARN_LENGTH, buildDeckLink, copyText, deckLinkBase, shippedDeckLink } from './deckLink'
import { resetBankCounts } from './bankCounts'
import { setLocale } from './locales'

enableAutoUnmount(afterEach)

// jsdom hides Node's (De)CompressionStream; real browsers ship them.
Object.assign(globalThis, { CompressionStream, DecompressionStream })

const storage = new Map<string, string>()
Object.defineProperty(window, 'localStorage', {
  value: {
    getItem: (k: string) => storage.get(k) ?? null,
    setItem: (k: string, v: string) => void storage.set(k, v),
    removeItem: (k: string) => void storage.delete(k),
    clear: () => storage.clear(),
  },
})

const deck = [
  {
    id: 'fake-0001',
    question: 'What is 2+2?',
    correct_answer: '4',
    incorrect_answers: ['3', '5', '22', 'a fish'],
    explanation: 'Basic arithmetic.',
  },
]
const deckJson = JSON.stringify(deck)
const loc = { protocol: 'https:', origin: 'https://example.test', pathname: '/quizzy/' }

beforeEach(() => {
  storage.clear()
  setLocale('en')
  setCustomBank([])
  resetBankCounts()
  setActivePinia(createPinia())
})

describe('encode / decode', () => {
  it('round-trips unicode through the compressed form', async () => {
    const text = JSON.stringify([{ q: 'Où est Zoë ? 🥴' }])
    const value = await encodeInlineBank(text)
    expect(value.startsWith(COMPRESSED_PREFIX)).toBe(true)
    expect(value).toMatch(/^z\.[A-Za-z0-9_-]+$/)
    expect(await decodeInlineBank(value)).toBe(text)
  })

  it('still decodes the legacy plain base64url form', async () => {
    const b64 = btoa(deckJson).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
    expect(await decodeInlineBank(b64)).toBe(deckJson)
  })

  it('compresses a repetitive deck well below its plain size', async () => {
    const big = JSON.stringify(Array.from({ length: 50 }, (_, i) => ({ ...deck[0], id: `fake-${i}` })))
    expect((await encodeInlineBank(big)).length).toBeLessThan(big.length / 3)
  })
})

describe('buildDeckLink', () => {
  it('builds an absolute link on the app base and opens fresh to the same deck', async () => {
    const link = await buildDeckLink(`  ${deckJson}\n`, loc)
    expect(link.url.startsWith('https://example.test/quizzy/?bank=z.')).toBe(true)
    expect(link.long).toBe(false)
    const result = await loadCustomBankParam(link.url)
    expect(result!.errors).toEqual([])
    expect(result!.questions.map((q) => q.question)).toEqual(['What is 2+2?'])
    expect(gateForBank(result)).toBeNull()
  })

  it('drops search/hash from the base and ignores a current ?bank=', () => {
    expect(deckLinkBase({ ...loc, pathname: '/quizzy/?bank=zzz#x' })).toBe('https://example.test/quizzy/')
  })

  it('flags links over the length threshold', async () => {
    // incompressible text keeps the link long
    let seed = 1
    const noise = Array.from({ length: 3000 }, () => ((seed = (seed * 48271) % 2147483647) % 36).toString(36)).join('')
    const link = await buildDeckLink(JSON.stringify([{ ...deck[0], explanation: noise }]), loc)
    expect(link.length).toBeGreaterThan(LINK_WARN_LENGTH)
    expect(link.long).toBe(true)
  })

  it('rejects non-JSON text', async () => {
    await expect(buildDeckLink('nope', loc)).rejects.toThrow()
  })
})

describe('shipped quiz links', () => {
  it('are short, relative-file links on the app base, with no compression', () => {
    const link = shippedDeckLink('costa-rica-bank_en.json', loc)!
    expect(link.url).toBe('https://example.test/quizzy/?bank=costa-rica-bank_en.json')
    expect(link.long).toBe(false)
    expect(shippedDeckLink('not-shipped.json', loc)).toBeNull()
  })
  it('uses the public app URL off https (Capacitor/localhost)', () => {
    const l = shippedDeckLink('demo-bank.json', { protocol: 'http:', origin: 'http://localhost', pathname: '/' })!
    expect(l.url).toBe('https://erwangranger.github.io/quizzy/?bank=demo-bank.json')
  })
})

describe('relative ?bank= path safety', () => {
  it('accepts plain file names and subpaths', () => {
    for (const ok of ['a.json', 'logic-bank_en.json', 'sub/dir/a.json', 'demo-bank.json?v=2']) {
      expect(isSafeRelativeBankPath(ok)).toBe(true)
    }
  })
  it('refuses traversal, absolute, protocol-relative and odd paths without fetching', async () => {
    const bad = [
      '../a.json',
      'a/../../b.json',
      '/etc/a.json',
      '//evil.example/a.json',
      'a\\b.json',
      '%2e%2e/a.json',
      'javascript:x.json',
      './a.json',
      'a..json/../b.json',
    ]
    const fetchSpy = vi.fn()
    Object.defineProperty(window, 'fetch', { configurable: true, value: fetchSpy })
    for (const v of bad) {
      expect(isSafeRelativeBankPath(v)).toBe(false)
      const r = await loadCustomBankParam(`https://example.test/quizzy/?bank=${encodeURIComponent(v)}`)
      expect(r!.questions).toEqual([])
      expect(r!.errors[0]).toContain('not allowed')
    }
    expect(fetchSpy).not.toHaveBeenCalled()
  })
})

describe('corrupt links fail with a visible error gate', () => {
  const cases: Record<string, string> = {
    'garbage compressed payload': `${COMPRESSED_PREFIX}AAAA`,
    'truncated compressed payload': '',
    'not base64': '!!!notbase64!!!',
    'valid base64, not JSON': btoa('hello'),
  }
  for (const [name, value] of Object.entries(cases)) {
    it(name, async () => {
      let v = value
      if (name.startsWith('truncated')) v = (await encodeInlineBank(deckJson)).slice(0, 20)
      const result = await loadCustomBankParam(`https://example.test/quizzy/?bank=${v}`)
      expect(result!.questions).toEqual([])
      const gate = gateForBank(result)
      expect(gate?.kind).toBe('error')
    })
  }

  it('a payload that inflates past the cap is refused, not buffered', async () => {
    const bomb = await encodeInlineBank(JSON.stringify(['x'.repeat(5 * 1024 * 1024 + 10)]))
    // encoding refuses nothing (input is under the cap only when compressed), so decode must
    const result = await loadCustomBankParam(`https://example.test/?bank=${bomb}`)
    expect(result!.questions).toEqual([])
    expect(gateForBank(result)?.kind).toBe('error')
  })
})

describe('copyText', () => {
  afterEach(() => {
    delete (window.navigator as unknown as Record<string, unknown>).clipboard
  })
  it('true on success, false when the clipboard refuses', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(window.navigator, 'clipboard', { configurable: true, value: { writeText } })
    expect(await copyText('https://x.test/')).toBe(true)
    expect(writeText).toHaveBeenCalledWith('https://x.test/')
    writeText.mockRejectedValue(new Error('denied'))
    expect(await copyText('a')).toBe(false)
  })
})

describe('Starter share links', () => {
  afterEach(() => {
    delete (window.navigator as unknown as Record<string, unknown>).clipboard
    vi.restoreAllMocks()
  })

  function stubFetch() {
    const impl = vi.fn(async () => new Response(deckJson, { status: 200 }))
    Object.defineProperty(window, 'fetch', { configurable: true, value: impl })
  }

  it('lists a hyperlink per shipped quiz and the copy button copies the absolute URL with feedback', async () => {
    stubFetch()
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(window.navigator, 'clipboard', { configurable: true, value: { writeText } })
    const wrapper = mount(Starter)
    await wrapper.find('button.custom-fold').trigger('click')
    await flushPromises()
    const anchors = wrapper.findAll('a.deck-link')
    const href = anchors[0].attributes('href')!
    expect(href).toMatch(/^https?:\/\/[^?]+\?bank=[A-Za-z0-9_-]+\.json$/)
    expect(href.length).toBeLessThan(120)
    await wrapper.find('button.deck-link-copy').trigger('click')
    await flushPromises()
    expect(writeText).toHaveBeenCalledWith(href)
    expect(wrapper.find('button.deck-link-copy').text()).toBe('Link copied!')
    expect(wrapper.find('[role=status]').text()).toBe('Link copied!')
  })

  it('shows a readable message when the clipboard refuses', async () => {
    stubFetch()
    Object.defineProperty(window.navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn().mockRejectedValue(new Error('denied')) },
    })
    const wrapper = mount(Starter)
    await wrapper.find('button.custom-fold').trigger('click')
    await wrapper.find('button.deck-link-copy').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Could not copy')
  })

  it('a pasted deck gets its own link', async () => {
    stubFetch()
    const wrapper = mount(Starter)
    await wrapper.find('button.custom-fold').trigger('click')
    await wrapper.find('textarea').setValue(deckJson)
    await wrapper.find('button.custom-load').trigger('click')
    await vi.waitFor(() => expect(wrapper.find('li.own-link a.deck-link').exists()).toBe(true))
    const href = wrapper.find('li.own-link a.deck-link').attributes('href')!
    const result = await loadCustomBankParam(href)
    expect(result!.questions).toHaveLength(1)
  })
})
