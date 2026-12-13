// Share composition tests (t_569c267f): the URL formula is pinned hard
// because it is the one place a bug exports player content (the ?bank=
// inline deck) or dead-ends recipients (bare origin on the Pages subpath);
// the text is pinned because it is what recipients see and what the card
// previews.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { appShareUrl, buildShareText, CATEGORY_EMOJI, type SharePayload } from './share'
import { CATEGORIES } from './questions/schema'
import { setLocale, t } from './locales'

afterEach(() => {
  setLocale('en')
  vi.unstubAllEnvs()
})

describe('share emoji map', () => {
  it('covers every Category member and nothing else', () => {
    expect(Object.keys(CATEGORY_EMOJI).sort()).toEqual([...CATEGORIES].sort())
  })

  it('pins the spec-of-record emoji', () => {
    expect(CATEGORY_EMOJI).toEqual({
      geography: '🌍',
      history: '🏛️',
      science: '🔬',
      'arts-literature': '🎨',
      entertainment: '🎬',
      'sports-leisure': '⚽',
      music: '🎵',
      'food-drink': '🍽️',
      technology: '💻',
      'recent-news': '📰',
      'course-materials': '📚',
      custom: '🧩',
    })
  })
})

describe('appShareUrl', () => {
  it('pins origin + pathname on the Pages subpath (no dead 404 share)', () => {
    expect(
      appShareUrl({ protocol: 'https:', origin: 'https://erwangranger.github.io', pathname: '/quizzy/' }),
    ).toBe('https://erwangranger.github.io/quizzy/?utm_source=share')
  })

  it('carries neither search nor hash, even on a bank URL (no inline-deck export)', () => {
    // A location carrying a full inline ?bank= deck and other params: only
    // protocol/origin/pathname are read, by signature and by construction.
    const loc = {
      protocol: 'https:',
      origin: 'https://erwangranger.github.io',
      pathname: '/quizzy/',
      search: '?bank=eyJ0aXRsZSI6IlRoZSB3aG9sZSBkZWNrIn0%3D&foo=bar',
      hash: '#question/3',
    }
    expect(appShareUrl(loc)).toBe('https://erwangranger.github.io/quizzy/?utm_source=share')
  })

  it('falls back to the production URL on non-https runtimes (Capacitor guard)', () => {
    expect(
      appShareUrl({ protocol: 'capacitor:', origin: 'capacitor://localhost', pathname: '/index.html' }),
    ).toBe('https://erwangranger.github.io/quizzy/?utm_source=share')
  })

  it('honors a build-time VITE_PUBLIC_APP_URL override on non-https runtimes', () => {
    vi.stubEnv('VITE_PUBLIC_APP_URL', 'https://example.com/app/')
    expect(
      appShareUrl({ protocol: 'http:', origin: 'http://localhost:4173', pathname: '/' }),
    ).toBe('https://example.com/app/?utm_source=share')
  })
})

function soloPayload(overrides: Partial<SharePayload> = {}): SharePayload {
  return {
    solo: true,
    scoreLine: t('gameover.score', { score: 12, total: 15 }),
    message: t('message.8'),
    grid: [
      { category: 'geography', count: 4 },
      { category: 'entertainment', count: 3 },
      { category: 'science', count: 2 },
    ],
    standings: [],
    total: 15,
    tie: false,
    tieBreakPending: false,
    ...overrides,
  }
}

function multiPayload(overrides: Partial<SharePayload> = {}): SharePayload {
  return {
    solo: false,
    scoreLine: '',
    grid: [],
    standings: [
      { rank: 1, name: 'Les Kamérides', points: 14, correct: 12 },
      { rank: 1, name: 'Les Krakens', points: 14, correct: 12 },
      { rank: 3, name: 'Les Quiztophiles', points: 9, correct: 8 },
    ],
    total: 15,
    tie: true,
    tieBreakPending: false,
    ...overrides,
  }
}

describe('buildShareText (en)', () => {
  it('solo: title, score line, emoji grid, message, URL line', () => {
    expect(buildShareText(soloPayload()).split('\n')).toEqual([
      'Quizzy 🥴',
      'Score: 12/15',
      '🌍 4 · 🎬 3 · 🔬 2',
      "You're on your way to becoming a quiz master.",
      'Play at https://erwangranger.github.io/quizzy/?utm_source=share',
    ])
  })

  it('solo with zero correct: the score line and message still carry, no grid line', () => {
    const text = buildShareText(
      soloPayload({
        scoreLine: t('gameover.score', { score: 0, total: 15 }),
        message: t('message.0'),
        grid: [],
      }),
    )
    expect(text.split('\n')).toEqual([
      'Quizzy 🥴',
      'Score: 0/15',
      t('message.0'),
      'Play at https://erwangranger.github.io/quizzy/?utm_source=share',
    ])
  })

  it('multiplayer: plain repeated ranks, points and correct counts', () => {
    expect(buildShareText(multiPayload({ tie: false })).split('\n')).toEqual([
      'Quizzy 🥴',
      '1. Les Kamérides · 14 pts · 12/15 correct',
      '1. Les Krakens · 14 pts · 12/15 correct',
      '3. Les Quiztophiles · 9 pts · 8/15 correct',
      'Play at https://erwangranger.github.io/quizzy/?utm_source=share',
    ])
  })

  it('tie with a pending tie-break: the pending line, never a winner', () => {
    const text = buildShareText(multiPayload({ tie: true, tieBreakPending: true }))
    expect(text).toContain(t('share.tiePending'))
    expect(text).not.toContain(t('share.tieTied'))
  })

  it('tie without a tie-break: the tied-game line', () => {
    const text = buildShareText(multiPayload({ tie: true, tieBreakPending: false }))
    expect(text).toContain(t('share.tieTied'))
    expect(text).not.toContain(t('share.tiePending'))
  })

  it('untied multiplayer carries neither tie line', () => {
    const text = buildShareText(multiPayload({ tie: false, tieBreakPending: false }))
    expect(text).not.toContain(t('share.tieTied'))
    expect(text).not.toContain(t('share.tiePending'))
  })
})

describe('buildShareText (fr)', () => {
  it('standings, tie and URL lines follow the fr dictionary', () => {
    setLocale('fr')
    const text = buildShareText(multiPayload({ tie: true, tieBreakPending: true }))
    const lines = text.split('\n')
    expect(lines[0]).toBe('Quizzy 🥴')
    expect(lines[1]).toBe('1. Les Kamérides · 14 pts · 12/15 bonnes réponses')
    expect(lines[2]).toBe('1. Les Krakens · 14 pts · 12/15 bonnes réponses')
    expect(lines[3]).toBe('3. Les Quiztophiles · 9 pts · 8/15 bonnes réponses')
    expect(lines[4]).toBe('Départage en cours : une question supplémentaire désigne le vainqueur.')
    expect(lines[5]).toBe('Joue sur https://erwangranger.github.io/quizzy/?utm_source=share')
  })

  it('the fr score message the share composes is French, not the old English quirk', () => {
    setLocale('fr')
    expect(t('message.10')).not.toContain('Holy')
    expect(t('message.10')).toBe('Saperlipopette !! Un score parfait ! Excellent travail.')
  })
})
