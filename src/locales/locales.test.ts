// Pins the locale layer (BACKLOG.md P2: src/locales/ had no test file):
// t() placeholder substitution, the custom-bank categoryLabel branch, and
// French dictionary spot checks. Only compile-time key parity existed before.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { watch } from 'vue'
import {
  activeLocale,
  categoryLabel,
  en,
  fr,
  LANG_KEY,
  restoreLang,
  syncDocumentLocale,
  setLocale,
  storedLang,
  t,
} from './index'
import { setCustomBank } from '../customBank'
import type { Question } from '../questions/schema'

const bankQuestion: Question = {
  id: 'custom-0001',
  lang: 'en',
  category: 'custom',
  difficulty: 1,
  question: 'Sample?',
  correct_answer: 'Yes',
  incorrect_answers: ['No', 'Maybe', 'Never', 'Banana'],
  explanation: 'Because the sample says so.',
  source_url: null,
  as_of: null,
  origin: 'human',
  reviewed: true,
}

describe('locales', () => {
  beforeEach(() => {
    setLocale('en')
    setCustomBank([])
  })

  it('substitutes every {param} placeholder, stringifying numbers', () => {
    expect(t('gameboard.turn', { name: 'Ada' })).toBe("Ada's Turn")
    expect(t('starter.resumeHint', { round: 3, total: 10 })).toBe('Question 3 of 10')
    expect(t('gameover.points', { points: 12 })).toBe('12 pts')
    // A single-letter param in a longer template substitutes cleanly
    expect(t('starter.playerName', { n: 4 })).toBe('Name of player 4')
  })

  it('night totals keys interpolate games and champion names (en and fr)', () => {
    expect(t('gameover.night.after', { games: 3 })).toBe('Totals after 3 games')
    expect(t('gameover.night.champion', { names: 'Ada & Bob' })).toBe('Night champion: Ada & Bob')
    setLocale('fr')
    expect(t('gameover.night.after', { games: 3 })).toBe('Totaux après 3 parties')
    expect(t('gameover.night.champion', { names: 'Ada & Bob' })).toBe('Champion de la soirée : Ada & Bob')
    setLocale('en')
  })

  it('leaves a placeholder as-is when its param is not supplied', () => {
    expect(t('starter.resumeHint', { total: 10 })).toBe('Question {round} of 10')
    expect(t('gameboard.turn')).toBe("{name}'s Turn")
  })

  it('switches dictionaries on setLocale and back', () => {
    setLocale('fr')
    expect(activeLocale.value).toBe('fr')
    expect(t('questions.next')).toBe('Suivant')
    expect(t('difficulty.3')).toBe('Difficile')
    expect(t('gameboard.turn', { name: 'Léa' })).toBe('Au tour de Léa')
    expect(t('questions.poolReset')).toContain('déjà été vues')

    setLocale('en')
    expect(t('questions.next')).toBe('Next')
  })

  it('labels the custom category with the bank name once a bank is loaded', () => {
    // No bank: plain localized category in both dictionaries
    expect(categoryLabel('custom')).toBe('Custom')
    setLocale('fr')
    expect(categoryLabel('custom')).toBe('Personnalisé')

    // Bank loaded: "Custom: {bank}" / "Personnalisé: {bank}"
    setLocale('en')
    setCustomBank([bankQuestion], 'demo-bank')
    expect(categoryLabel('custom')).toBe('Custom: demo-bank')
    setLocale('fr')
    expect(categoryLabel('custom')).toBe('Personnalisé: demo-bank')
  })

  it('falls back to the raw slug for categories without a key', () => {
    expect(categoryLabel('geography')).toBe('Geography')
    expect(categoryLabel('not-a-category')).toBe('not-a-category')
    setLocale('fr')
    expect(categoryLabel('geography')).toBe('Géographie')
    expect(categoryLabel('not-a-category')).toBe('not-a-category')
  })
})

// Dictionary parity (issue #148): the fr type annotation pins parity at
// compile time; this pins it at runtime too, so a key added to one
// dictionary but not the other can never ship silently. The news-horizon
// key is asserted in both dictionaries with its exact shipped strings.
describe('dictionary parity (issue #148)', () => {
  beforeEach(() => {
    // The preceding describe's last test leaves the locale on fr.
    setLocale('en')
  })

  it('fr carries every en key and nothing else', () => {
    expect(Object.keys(fr).sort()).toEqual(Object.keys(en).sort())
    expect(Object.keys(en)).toContain('about.newsHorizon')
  })

  it('about.newsHorizon ships in both dictionaries with the {date} placeholder', () => {
    expect(t('about.newsHorizon', { date: '2026-12-11' })).toBe('news through 2026-12-11')
    setLocale('fr')
    expect(t('about.newsHorizon', { date: '2026-12-09' })).toBe("actualités jusqu'au 2026-12-09")
  })
})

// A11y (UX review F2): <html lang> and the tab title must follow the active
// locale. main.ts itself cannot be imported here (it boots and mounts the
// whole app at module scope), so the wiring test replicates main.ts's shape:
// an immediate, sync watch on activeLocale calling syncDocumentLocale.
describe('document locale sync (F2)', () => {
  beforeEach(() => {
    setLocale('en')
  })

  afterEach(() => {
    // Leave the shared jsdom document as this file found it.
    document.documentElement.lang = 'en'
    document.title = ''
  })

  it('syncDocumentLocale() sets <html lang> and the localized tab title', () => {
    setLocale('fr')
    syncDocumentLocale()
    expect(document.documentElement.lang).toBe('fr')
    expect(document.title).toBe(t('app.title'))

    setLocale('en')
    syncDocumentLocale()
    expect(document.documentElement.lang).toBe('en')
    expect(document.title).toBe(t('app.title'))
  })

  it('main.ts wiring: an immediate, sync watch syncs on boot and on every switch', () => {
    // Same options main.ts passes: immediate covers boot (restored or default
    // locale) before first render; sync keeps the attribute in the same tick
    // as the switch instead of a later render flush.
    const stop = watch(activeLocale, syncDocumentLocale, { immediate: true, flush: 'sync' })
    expect(document.documentElement.lang).toBe('en')
    expect(document.title).toBe(t('app.title'))

    setLocale('fr')
    expect(document.documentElement.lang).toBe('fr')
    expect(document.title).toBe(t('app.title'))

    // After stop() the document no longer follows: main.ts keeps its watcher
    // alive for the app's lifetime, this test does not.
    stop()
    setLocale('en')
    expect(document.documentElement.lang).toBe('fr')
  })
})

// Language persistence (UX review F13): the chosen language survives a
// reload. The store side (setSetup mirrors the persisted key) is covered in
// store.test.ts; main.ts cannot be imported here (it boots and mounts the
// whole app), so the boot sequence is pinned piecewise through restoreLang().
describe('language persistence (F13)', () => {
  beforeEach(() => {
    // setLocale('en') first (resets the activeLocale module state), then wipe
    // storage so the persistence tests always start from a clean key.
    setLocale('en')
    window.localStorage.clear()
  })

  afterEach(() => {
    window.localStorage.clear()
  })

  it('persists the choice on setLocale and survives a round-trip', () => {
    setLocale('fr')
    expect(window.localStorage.getItem(LANG_KEY)).toBe('fr')
    setLocale('en')
    expect(window.localStorage.getItem(LANG_KEY)).toBe('en')
  })

  it('storedLang() falls back to "en" on absent or corrupt values, without throwing', () => {
    expect(storedLang()).toBe('en') // key absent
    for (const bad of ['banana', '"fr"', '12', 'FR', 'null', '']) {
      window.localStorage.setItem(LANG_KEY, bad)
      expect(storedLang()).toBe('en')
    }
    window.localStorage.setItem(LANG_KEY, 'fr')
    expect(storedLang()).toBe('fr')
  })

  it('restoreLang() reactivates the persisted locale and stays read-only', () => {
    window.localStorage.setItem(LANG_KEY, 'fr')
    expect(restoreLang()).toBe('fr')
    expect(activeLocale.value).toBe('fr')
    // Restore reads, it never writes: the persisted key is setLocale's job.
    expect(window.localStorage.getItem(LANG_KEY)).toBe('fr')

    setLocale('en')
    window.localStorage.setItem(LANG_KEY, 'banana')
    expect(restoreLang()).toBe('en')
    expect(activeLocale.value).toBe('en')
    // Corrupt values are ignored on restore, not repaired (theme.ts parity).
    expect(window.localStorage.getItem(LANG_KEY)).toBe('banana')
  })
})
