// Bank counts (#93): the launcher chips and the About list show each shipped
// bank's real question count, fetched from the served file and normalized
// exactly like the ?bank= loader runs, so a displayed count always matches
// what clicking the bank loads. Covers the fetch+normalize pass, the shared
// one-shot cache, the unknown-count fallback when a fetch fails, and the
// label rendering (suffix only when the count is actually known).
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { bankCount, bankCountLabel, loadBankCounts, resetBankCounts } from './bankCounts'
import { customQuizzes } from './shippedBanks'

function question(id: string, text: string): unknown {
  return {
    id,
    question: text,
    correct_answer: 'Paris',
    incorrect_answers: ['Lyon', 'Marseille', 'Rome', 'a croissant'],
    explanation: 'Well-known geography.',
  }
}

// Two banks with known sizes; every other launcher file 404s. demo-bank's
// second item is invalid (3 incorrect answers): the same normalization the
// loader runs must drop it, so the chip shows the playable count, not the
// raw array length.
const bankBodies: Record<string, string> = {
  'sample-bank.json': JSON.stringify([
    question('cnt-0001', 'Count check question one?'),
    question('cnt-0002', 'Count check question two?'),
  ]),
  'demo-bank.json': JSON.stringify([
    question('cnt-0003', 'Count check question three?'),
    {
      id: 'cnt-0004',
      question: 'Count check question four?',
      correct_answer: 'x',
      incorrect_answers: ['y', 'z', 'w'],
    },
  ]),
}

let originalFetch: typeof window.fetch | null = null
let fetchCalls: string[] = []

function mockFetchFromBodies(): void {
  originalFetch = window.fetch
  Object.defineProperty(window, 'fetch', {
    configurable: true,
    value: (input: string | URL | Request) => {
      const file = String(input)
      fetchCalls.push(file)
      const body = bankBodies[file]
      if (body === undefined) return Promise.resolve(new Response('nope', { status: 404 }))
      return Promise.resolve(new Response(body))
    },
  })
}

function mockFetchFailing(): void {
  originalFetch = window.fetch
  Object.defineProperty(window, 'fetch', {
    configurable: true,
    value: (input: string | URL | Request) => {
      fetchCalls.push(String(input))
      return Promise.resolve(new Response('nope', { status: 404 }))
    },
  })
}

afterEach(() => {
  if (originalFetch !== null) {
    Object.defineProperty(window, 'fetch', { configurable: true, value: originalFetch })
    originalFetch = null
  }
})

beforeEach(() => {
  resetBankCounts()
  fetchCalls = []
})

describe('bank counts', () => {
  it('counts each shipped bank from its fetched file, normalized like the loader', async () => {
    mockFetchFromBodies()
    await loadBankCounts()

    expect(bankCount('sample-bank.json')).toBe(2)
    // The invalid item is dropped by the loader's own normalization
    expect(bankCount('demo-bank.json')).toBe(1)
    // Every fetched file got exactly one request
    expect(fetchCalls).toHaveLength(customQuizzes.length)
    // Banks whose fetch failed (404 here) stay unknown, not zero
    for (const quiz of customQuizzes) {
      if (quiz.file in bankBodies) continue
      expect(bankCount(quiz.file)).toBeNull()
    }
  })

  it('renders the count suffix only when the count is known', async () => {
    // Unknown count: bare name, never "(?)" or "(0)"
    expect(bankCountLabel('Canada sample', 'sample-bank.json')).toBe('Canada sample')

    mockFetchFromBodies()
    await loadBankCounts()
    expect(bankCountLabel('Canada sample', 'sample-bank.json')).toBe('Canada sample (2)')
    // A successfully counted file shows its normalized count
    expect(bankCountLabel('Quick demo', 'demo-bank.json')).toBe('Quick demo (1)')
  })

  it('fetches once per page load: a second pass hits the shared cache', async () => {
    mockFetchFromBodies()
    await loadBankCounts()
    const afterFirst = fetchCalls.length
    expect(afterFirst).toBe(customQuizzes.length)

    await loadBankCounts()
    await loadBankCounts()
    expect(fetchCalls).toHaveLength(afterFirst)
  })

  it('a failed fetch leaves every count unknown and labels fall back to names', async () => {
    mockFetchFailing()
    await loadBankCounts()
    for (const quiz of customQuizzes) {
      expect(bankCount(quiz.file)).toBeNull()
      expect(bankCountLabel(quiz.name, quiz.file)).toBe(quiz.name)
    }
    expect(fetchCalls).toHaveLength(customQuizzes.length) // tried, then gave up gracefully
  })
})
