// The store's view of a language bank load: Start waits on bankLoading, a
// failed load sets bankError, and a retry clears it. The bundled loader is
// replaced here so the failure and the pending state can be driven exactly.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { setLocale } from '../locales'
import { useGameStore } from './store'

const bank = vi.hoisted(() => ({
  fail: null as string | null,
  gate: null as Promise<void> | null,
}))

vi.mock('../questions/bundled', async (importOriginal) => {
  const orig = await importOriginal<typeof import('../questions/bundled')>()
  return {
    ...orig,
    loadBundledBank: async (lang: string) => {
      if (bank.gate) await bank.gate
      if (bank.fail === lang) throw new Error(`question bank ${lang} failed to load`)
    },
  }
})

describe('store bank loading', () => {
  beforeEach(() => {
    setLocale('en')
    setActivePinia(createPinia())
    bank.fail = null
    bank.gate = null
  })

  it('flags bankLoading while a language switch fetches its bank', async () => {
    let release: () => void = () => {}
    bank.gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const store = useGameStore()

    store.setSetup({ lang: 'fr' })
    expect(store.bankLoading).toBe(true)

    release()
    await vi.waitFor(() => expect(store.bankLoading).toBe(false))
    expect(store.bankError).toBe(false)
  })

  it('sets bankError on a failed load and clears it on retry', async () => {
    bank.fail = 'fr'
    const store = useGameStore()

    store.setSetup({ lang: 'fr' })
    await vi.waitFor(() => expect(store.bankError).toBe(true))
    expect(store.bankLoading).toBe(false)

    bank.fail = null
    await store.loadBank('fr')
    expect(store.bankError).toBe(false)
    expect(store.bankLoading).toBe(false)
  })
})
