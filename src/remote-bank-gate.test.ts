// Remote ?bank= host disclosure (t_fcf9a351): a remote deck is gated behind an
// acknowledgement that names its host, a failed or unparseable remote load
// shows its error and offers no game, and relative or inline decks are not
// gated. Source-link hosts come from hostOf. The gate component itself is
// mounted at the bottom of this file.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import BankGate from './components/BankGate.vue'
import {
  acknowledgeBankGate,
  bankGate,
  gateForBank,
  hostOf,
  loadCustomBankParam,
  type CustomBankResult,
} from './customBank'
import type { Question } from './questions/schema'

enableAutoUnmount(afterEach)

const remoteQuestion = {
  id: 'bank-0001',
  lang: 'en',
  category: 'custom',
  difficulty: 1,
  question: 'Where is the remote deck from?',
  correct_answer: 'Elsewhere',
  incorrect_answers: ['Here', 'Nowhere', 'Somewhere', 'Anywhere'],
  explanation: 'It came from a link.',
  source_url: 'https://news.example.test/story',
  as_of: null,
  origin: 'human',
  reviewed: true,
} as unknown as Question

const original = window.fetch
function stubFetch(response: () => Response | Promise<Response>): void {
  Object.defineProperty(window, 'fetch', { configurable: true, value: response })
}
function hrefWithBank(value: string): string {
  return `https://quizzy.test/?bank=${encodeURIComponent(value)}`
}

beforeEach(() => {
  bankGate.value = null
})
afterEach(() => {
  Object.defineProperty(window, 'fetch', { configurable: true, value: original })
  bankGate.value = null
})

describe('hostOf', () => {
  it('returns the hostname of an http(s) URL', () => {
    expect(hostOf('https://evil.example/bank.json?v=2')).toBe('evil.example')
  })

  it('returns null for a URL that does not parse', () => {
    expect(hostOf('https://')).toBeNull()
    expect(hostOf('not a url')).toBeNull()
  })
})

describe('gateForBank', () => {
  const base = { errors: [], name: null, remote: false }

  it('gates nothing without a bank result', () => {
    expect(gateForBank(null)).toBeNull()
  })

  it('never gates a relative or inline deck', () => {
    const loaded: CustomBankResult = { ...base, questions: [remoteQuestion], source: 'demo-bank.json' }
    expect(gateForBank(loaded)).toBeNull()
    expect(gateForBank({ ...loaded, source: 'inline bank' })).toBeNull()
    const failed: CustomBankResult = {
      ...base,
      questions: [],
      errors: ['bank fetch failed: HTTP 404'],
      source: 'x.json',
    }
    expect(gateForBank(failed)).toBeNull()
  })

  it('asks for acknowledgement of the host for a loaded remote deck', () => {
    const loaded: CustomBankResult = {
      ...base,
      remote: true,
      questions: [remoteQuestion],
      source: 'https://evil.example/bank.json',
    }
    expect(gateForBank(loaded)).toEqual({ kind: 'ack', host: 'evil.example' })
  })

  it('shows the error for a failed remote deck and offers no game', () => {
    const failed: CustomBankResult = {
      ...base,
      remote: true,
      questions: [],
      errors: ['bank fetch failed: timed out after 10s'],
      source: 'https://slow.example/bank.json',
    }
    expect(gateForBank(failed)).toEqual({
      kind: 'error',
      source: 'https://slow.example/bank.json',
      errors: ['bank fetch failed: timed out after 10s'],
    })
  })

  it('never lets a remote deck with no playable questions pass silently', () => {
    const empty: CustomBankResult = { ...base, remote: true, questions: [], source: 'https://e.example/b.json' }
    expect(gateForBank(empty)).toEqual({
      kind: 'error',
      source: 'https://e.example/b.json',
      errors: ['deck has no playable questions'],
    })
  })
})

describe('loadCustomBankParam for remote decks', () => {
  it('marks a fetched http(s) deck as remote and gates it on its host', async () => {
    stubFetch(() => Promise.resolve(new Response(JSON.stringify([remoteQuestion]), { status: 200 })))
    const result = await loadCustomBankParam(hrefWithBank('https://evil.example/bank.json'))
    expect(result!.remote).toBe(true)
    expect(result!.questions).toHaveLength(1)
    expect(gateForBank(result)).toEqual({ kind: 'ack', host: 'evil.example' })
  })

  it('shows the raw string and an error for a malformed remote URL, without fetching', async () => {
    let fetched = false
    stubFetch(() => {
      fetched = true
      return Promise.resolve(new Response('[]', { status: 200 }))
    })
    const result = await loadCustomBankParam(hrefWithBank('https://'))
    expect(fetched).toBe(false)
    expect(result!.remote).toBe(true)
    expect(result!.questions).toEqual([])
    expect(gateForBank(result)).toEqual({
      kind: 'error',
      source: 'https://',
      errors: ['not a valid bank URL: https://'],
    })
  })

  it('marks a failed remote fetch as remote so its error is shown', async () => {
    stubFetch(() => Promise.resolve(new Response('nope', { status: 503 })))
    const result = await loadCustomBankParam(hrefWithBank('https://down.example/bank.json'))
    expect(result!.remote).toBe(true)
    expect(gateForBank(result)).toEqual({
      kind: 'error',
      source: 'https://down.example/bank.json',
      errors: ['bank fetch failed: HTTP 503'],
    })
  })
})

describe('BankGate component', () => {
  it('names the host and shows no game until acknowledged', async () => {
    bankGate.value = { kind: 'ack', host: 'evil.example' }
    const wrapper = mount(BankGate)
    expect(wrapper.find('#bank-gate-title').text()).toBe('Custom deck from evil.example')
    expect(wrapper.text()).toContain('Play this deck')

    await wrapper.find('button').trigger('click')
    expect(bankGate.value).toBeNull()
  })

  it('shows the raw source and its errors for a failed remote deck', () => {
    bankGate.value = {
      kind: 'error',
      source: 'https://evil.example/bank.json',
      errors: ['bank fetch failed: HTTP 404'],
    }
    const wrapper = mount(BankGate)
    expect(wrapper.find('#bank-gate-title').text()).toBe('This custom deck could not be loaded')
    expect(wrapper.text()).toContain('Link: https://evil.example/bank.json')
    expect(wrapper.text()).toContain('bank fetch failed: HTTP 404')
    expect(wrapper.text()).toContain('Open Quizzy without this deck')
    // The only control leaves the deck; it does not clear the gate in place.
    expect(wrapper.find('button').text()).toBe('Open Quizzy without this deck')
    expect(bankGate.value).not.toBeNull()
  })

  it('acknowledgeBankGate clears the gate', () => {
    bankGate.value = { kind: 'ack', host: 'x.example' }
    acknowledgeBankGate()
    expect(bankGate.value).toBeNull()
  })
})
