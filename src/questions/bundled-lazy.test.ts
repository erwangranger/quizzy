// Per-language on-demand loading of the shipped question banks. The banks are
// fetched JSON assets, so each test takes a fresh bundled.ts module graph (the
// vitest setup has already preloaded the shared one) and spies on fetch to see
// exactly which bank files a load requests.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Lang } from './schema'

type Bundled = typeof import('./bundled')

const questionsDir = join(process.cwd(), 'questions')
const shipped = readdirSync(questionsDir)
  .filter((f) => f.endsWith('.json'))
  .sort()

async function freshBundled(): Promise<Bundled> {
  vi.resetModules()
  return import('./bundled')
}

const realFetch = globalThis.fetch
let fetchSpy: ReturnType<typeof vi.fn>

beforeEach(() => {
  fetchSpy = vi.fn(realFetch)
  globalThis.fetch = fetchSpy as unknown as typeof fetch
})

afterEach(() => {
  globalThis.fetch = realFetch
})

// Basenames of every bank file requested so far through the spy.
function requestedFiles(): string[] {
  return fetchSpy.mock.calls.map(([input]) => {
    const href = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    return (new URL(href, 'http://localhost/').pathname.split('/').pop() ?? '').toString()
  })
}

function filesFor(bank: Record<string, Lang>, lang: Lang): string[] {
  return shipped.filter((f) => bank[f] === lang)
}

describe('bank file → language table', () => {
  it('names a language for every shipped bank file, and only shipped files', async () => {
    const { BANK_LANG } = await freshBundled()
    for (const file of shipped) expect(BANK_LANG[file], file).toBeDefined()
    for (const file of Object.keys(BANK_LANG)) expect(shipped, file).toContain(file)
  })

  it('gives every item the language of the file that holds it', async () => {
    const { BANK_LANG } = await freshBundled()
    for (const file of shipped) {
      const items = JSON.parse(readFileSync(join(questionsDir, file), 'utf8')) as { lang: string }[]
      for (const item of items) expect(item.lang, `${file}`).toBe(BANK_LANG[file])
    }
  })
})

describe('loadBundledBank (per-language fetch)', () => {
  it('fetches only the selected language and leaves the other unloaded', async () => {
    const { BANK_LANG, loadBundledBank, isBundledBankLoaded, bundledQuestions } = await freshBundled()
    expect(isBundledBankLoaded('fr')).toBe(false)

    await loadBundledBank('fr')

    expect(requestedFiles().sort()).toEqual(filesFor(BANK_LANG, 'fr'))
    expect(isBundledBankLoaded('fr')).toBe(true)
    expect(isBundledBankLoaded('en')).toBe(false)
    const pool = bundledQuestions()
    expect(pool.length).toBeGreaterThan(0)
    expect(pool.every((q) => q.lang === 'fr')).toBe(true)
  })

  it('adds the second language to the pool without refetching the first', async () => {
    const { BANK_LANG, loadBundledBank, bundledQuestions } = await freshBundled()
    await loadBundledBank('fr')
    const frOnly = bundledQuestions().length
    fetchSpy.mockClear()

    await loadBundledBank('en')

    expect(requestedFiles().sort()).toEqual(filesFor(BANK_LANG, 'en'))
    const langs = new Set(bundledQuestions().map((q) => q.lang))
    expect(langs).toEqual(new Set(['en', 'fr']))
    expect(bundledQuestions().length).toBeGreaterThan(frOnly)
  })

  it('shares one in-flight load between concurrent callers', async () => {
    const { BANK_LANG, loadBundledBank } = await freshBundled()
    await Promise.all([loadBundledBank('fr'), loadBundledBank('fr'), loadBundledBank('fr')])
    expect(requestedFiles().sort()).toEqual(filesFor(BANK_LANG, 'fr'))
  })

  it('rejects on a failed fetch, stays unloaded, and retries on the next call', async () => {
    const { loadBundledBank, isBundledBankLoaded } = await freshBundled()
    fetchSpy.mockImplementationOnce(async () => new Response('gone', { status: 500 }))

    await expect(loadBundledBank('en')).rejects.toThrow(/HTTP 500/)
    expect(isBundledBankLoaded('en')).toBe(false)

    await loadBundledBank('en')
    expect(isBundledBankLoaded('en')).toBe(true)
  })

  it('rejects a bank body that is not a JSON array', async () => {
    const { loadBundledBank } = await freshBundled()
    fetchSpy.mockImplementationOnce(async () => new Response('{}', { status: 200 }))
    await expect(loadBundledBank('en')).rejects.toThrow(/is not an array/)
  })
})
