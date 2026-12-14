// Pins the GA4 telemetry surface: the EVENTS/PARAMS constants must keep the
// names the SPEC section 3 telemetry list documents, and the analytics
// functions must emit exactly those names and param keys. event() swallows
// every error, so a typo here would otherwise be silent GA4 data loss.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Documented telemetry list (SPEC section 3 / BACKLOG.md P2)
const SPEC_EVENTS = ['game_start', 'game_resume', 'page_view', 'question_shown', 'question_answered', 'share_tapped']
const SPEC_PARAMS = [
  'mode',
  'players',
  'question_count',
  'round',
  'page_title',
  'page_location',
  'question_id',
  'category',
  'correct',
  'player_seat',
  'result_variant',
  'method',
  'outcome',
]

// Fresh module per test: analytics.ts caches `initialized` and reads the
// measurement ID at import time, so a reused instance would ignore a
// newly-stubbed env.
async function freshAnalytics(env: Record<string, string> = {}) {
  vi.resetModules()
  for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value)
  return await import('./analytics')
}

interface GtagWindow extends Window {
  dataLayer?: unknown[][]
}

function eventCalls(): unknown[][] {
  // gtag() queues its Arguments object (never a real array — that is the
  // documented gtm.js contract), so filter on entry[0], not Array.isArray.
  return ((window as GtagWindow).dataLayer ?? []).filter((entry) => (entry as unknown[])[0] === 'event') as unknown[][]
}

describe('analytics', () => {
  beforeEach(() => {
    ;(window as GtagWindow).dataLayer = []
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
    document.querySelectorAll('script[src*="googletagmanager"]').forEach((s) => s.remove())
  })

  it('keeps the constant names on the documented telemetry list', async () => {
    const { EVENTS, PARAMS } = await freshAnalytics()
    expect(Object.values(EVENTS).sort()).toEqual([...SPEC_EVENTS].sort())
    expect(Object.values(PARAMS).sort()).toEqual([...SPEC_PARAMS].sort())
  })

  it('emits exactly the documented event names and param keys', async () => {
    const { analytics, consent, EVENTS, PARAMS } = await freshAnalytics({
      VITE_GA_MEASUREMENT_ID: 'G-TEST-ID',
    })
    consent.grant() // analytics is opt-in: send only after an Accept

    analytics.gameStart('solo', 1, 10)
    analytics.gameResume('quizmaster', 2, 3)
    analytics.pageView('app-game-board')
    analytics.questionShown('geo-0001', 'geography')
    analytics.questionAnswered('geo-0001', true, 'solo', 1)

    const calls = eventCalls()
    expect(calls).toHaveLength(5)

    // Entries are gtag Arguments objects, so assert per slot (name, params)
    // rather than whole-entry equality
    expect(calls[0][1]).toBe(EVENTS.gameStart)
    expect(calls[0][2]).toEqual({
      [PARAMS.mode]: 'solo',
      [PARAMS.players]: 1,
      [PARAMS.questionCount]: 10,
    })
    expect(calls[1][1]).toBe(EVENTS.gameResume)
    expect(calls[1][2]).toEqual({
      [PARAMS.mode]: 'quizmaster',
      [PARAMS.players]: 2,
      [PARAMS.round]: 3,
    })
    expect(calls[2][1]).toBe(EVENTS.pageView)
    expect(Object.keys(calls[2][2] as object).sort()).toEqual([PARAMS.pageTitle, PARAMS.pageLocation].sort())
    expect(calls[3][1]).toBe(EVENTS.questionShown)
    expect(calls[3][2]).toEqual({
      [PARAMS.questionId]: 'geo-0001',
      [PARAMS.category]: 'geography',
    })
    expect(calls[4][1]).toBe(EVENTS.questionAnswered)
    expect(calls[4][2]).toEqual({
      [PARAMS.questionId]: 'geo-0001',
      [PARAMS.correct]: true,
      [PARAMS.mode]: 'solo',
      [PARAMS.playerSeat]: 1,
    })

    analytics.shareTapped('solo', 'share_sheet', 'completed')
    // eventCalls() filters the live dataLayer into a fresh array: re-capture
    // to see the new entry.
    expect(eventCalls()).toHaveLength(6)
    expect(eventCalls()[5][1]).toBe(EVENTS.shareTapped)
    expect(eventCalls()[5][2]).toEqual({
      [PARAMS.resultVariant]: 'solo',
      [PARAMS.method]: 'share_sheet',
      [PARAMS.outcome]: 'completed',
    })
  })

  it('is a no-op without a measurement ID: no events, no script tag', async () => {
    const { analytics } = await freshAnalytics()

    analytics.gameStart('solo', 1, 10)
    analytics.questionShown('geo-0001', 'geography')

    expect(eventCalls()).toHaveLength(0)
    expect(document.querySelector('script[src*="googletagmanager"]')).toBeNull()
  })

  it('clamps over-long custom-bank question ids to the GA4 100-char value limit (#51)', async () => {
    const { analytics, consent, PARAMS } = await freshAnalytics({ VITE_GA_MEASUREMENT_ID: 'G-TEST-ID' })
    consent.grant()

    // Two long ids that share their first 100+ characters: naive GA4
    // truncation would collapse them onto one bucket.
    const longA = `custom/${'a'.repeat(120)}-alpha`
    const longB = `custom/${'a'.repeat(120)}-beta`
    analytics.questionShown(longA, 'custom')
    analytics.questionShown(longB, 'custom')
    analytics.questionShown('geo-0001', 'geography')

    const ids = eventCalls().map((c) => (c[2] as Record<string, string>)[PARAMS.questionId])
    for (const id of ids) expect(id.length, id).toBeLessThanOrEqual(100)
    expect(ids[2]).toBe('geo-0001') // short ids pass through untouched
    expect(ids[0]).not.toBe(ids[1]) // distinct long ids stay distinct buckets

    // Deterministic: the same long id clamps to the same value every time,
    // so per-question counts still accumulate across reloads and devices.
    analytics.questionShown(longA, 'custom')
    expect(eventCalls()[3][2]).toMatchObject({ [PARAMS.questionId]: ids[0] })
  })

  it('injects the gtag bootstrap exactly once per page load', async () => {
    const { analytics, consent } = await freshAnalytics({ VITE_GA_MEASUREMENT_ID: 'G-TEST-ID' })
    consent.grant()

    analytics.gameStart('solo', 1, 10)
    analytics.questionShown('geo-0001', 'geography')

    expect(document.querySelectorAll('script[src*="googletagmanager"]')).toHaveLength(1)
  })
})

// Opt-in consent (decision 2026-12-14, option B). Nothing loads or sends
// until an explicit Accept; a Decline keeps it off for good.
describe('analytics consent (opt-in)', () => {
  beforeEach(() => {
    ;(window as GtagWindow).dataLayer = []
    window.localStorage.clear()
  })

  afterEach(() => {
    window.localStorage.clear()
    vi.unstubAllEnvs()
    vi.resetModules()
    document.querySelectorAll('script[src*="googletagmanager"]').forEach((s) => s.remove())
  })

  it('loads nothing and sends nothing before any choice is made', async () => {
    const { analytics, consent } = await freshAnalytics({ VITE_GA_MEASUREMENT_ID: 'G-TEST-ID' })

    analytics.gameStart('solo', 1, 10)
    analytics.pageView('app-game-board')
    analytics.questionShown('geo-0001', 'geography')

    expect(eventCalls()).toHaveLength(0)
    expect(document.querySelector('script[src*="googletagmanager"]')).toBeNull()
    expect(consent.needed()).toBe(true)
  })

  it('stays off after Decline, across later game starts and a fresh load', async () => {
    const first = await freshAnalytics({ VITE_GA_MEASUREMENT_ID: 'G-TEST-ID' })
    first.consent.deny()
    first.analytics.gameStart('solo', 1, 10)
    first.analytics.questionAnswered('geo-0001', true, 'solo', 1)

    expect(eventCalls()).toHaveLength(0)
    expect(document.querySelector('script[src*="googletagmanager"]')).toBeNull()
    expect(window.localStorage.getItem('quizzy.analytics-consent')).toBe('denied')
    expect(first.consent.needed()).toBe(false)

    // Reload: the stored Decline still holds, so the banner stays hidden.
    const reloaded = await freshAnalytics({ VITE_GA_MEASUREMENT_ID: 'G-TEST-ID' })
    reloaded.analytics.gameStart('solo', 1, 10)
    expect(eventCalls()).toHaveLength(0)
    expect(document.querySelector('script[src*="googletagmanager"]')).toBeNull()
    expect(reloaded.consent.needed()).toBe(false)
  })

  it('loads gtag on Accept and sends events from then on', async () => {
    const { analytics, consent, EVENTS } = await freshAnalytics({ VITE_GA_MEASUREMENT_ID: 'G-TEST-ID' })

    consent.grant()
    expect(document.querySelectorAll('script[src*="googletagmanager"]')).toHaveLength(1)
    expect(window.localStorage.getItem('quizzy.analytics-consent')).toBe('granted')
    expect(consent.needed()).toBe(false)

    analytics.gameStart('solo', 1, 10)
    expect(eventCalls()).toHaveLength(1) // gtag 'config' is not an event entry
    expect(eventCalls()[0][1]).toBe(EVENTS.gameStart)
  })

  it('an Accept survives a reload and loads gtag on the next game start', async () => {
    const first = await freshAnalytics({ VITE_GA_MEASUREMENT_ID: 'G-TEST-ID' })
    first.consent.grant()
    document.querySelectorAll('script[src*="googletagmanager"]').forEach((s) => s.remove())

    const reloaded = await freshAnalytics({ VITE_GA_MEASUREMENT_ID: 'G-TEST-ID' })
    expect(reloaded.consent.needed()).toBe(false)
    reloaded.analytics.gameStart('solo', 1, 10)
    expect(document.querySelectorAll('script[src*="googletagmanager"]')).toHaveLength(1)
  })

  it('stops sending as soon as the visitor declines, without a reload', async () => {
    const { analytics, consent } = await freshAnalytics({ VITE_GA_MEASUREMENT_ID: 'G-TEST-ID' })
    consent.grant()
    analytics.gameStart('solo', 1, 10)
    const sentBefore = eventCalls().length

    consent.deny()
    analytics.questionShown('geo-0001', 'geography')
    expect(eventCalls()).toHaveLength(sentBefore)
  })

  it('never asks and never loads without a measurement ID', async () => {
    const { analytics, consent } = await freshAnalytics()

    expect(consent.needed()).toBe(false)
    consent.grant()
    analytics.gameStart('solo', 1, 10)
    expect(document.querySelector('script[src*="googletagmanager"]')).toBeNull()
    expect(eventCalls()).toHaveLength(0)
  })

  it('still records a choice when localStorage is unavailable (session fallback)', async () => {
    const { analytics, consent } = await freshAnalytics({ VITE_GA_MEASUREMENT_ID: 'G-TEST-ID' })
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota')
    })
    const getItem = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied')
    })
    try {
      consent.grant()
      analytics.gameStart('solo', 1, 10)
      expect(eventCalls().length).toBeGreaterThan(0)
      expect(consent.needed()).toBe(false)
    } finally {
      setItem.mockRestore()
      getItem.mockRestore()
    }
  })
})
