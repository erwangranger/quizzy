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
  return ((window as GtagWindow).dataLayer ?? []).filter(
    (entry) => (entry as unknown[])[0] === 'event',
  ) as unknown[][]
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
    const { analytics, EVENTS, PARAMS } = await freshAnalytics({
      VITE_GA_MEASUREMENT_ID: 'G-TEST-ID',
    })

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
    expect(Object.keys(calls[2][2] as object).sort()).toEqual(
      [PARAMS.pageTitle, PARAMS.pageLocation].sort(),
    )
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
    const { analytics, PARAMS } = await freshAnalytics({ VITE_GA_MEASUREMENT_ID: 'G-TEST-ID' })

    // Two long ids that share their first 100+ characters: naive GA4
    // truncation would collapse them onto one bucket.
    const longA = `custom/${'a'.repeat(120)}-alpha`
    const longB = `custom/${'a'.repeat(120)}-beta`
    analytics.questionShown(longA, 'custom')
    analytics.questionShown(longB, 'custom')
    analytics.questionShown('geo-0001', 'geography')

    const ids = eventCalls().map(
      (c) => (c[2] as Record<string, string>)[PARAMS.questionId],
    )
    for (const id of ids) expect(id.length, id).toBeLessThanOrEqual(100)
    expect(ids[2]).toBe('geo-0001') // short ids pass through untouched
    expect(ids[0]).not.toBe(ids[1]) // distinct long ids stay distinct buckets

    // Deterministic: the same long id clamps to the same value every time,
    // so per-question counts still accumulate across reloads and devices.
    analytics.questionShown(longA, 'custom')
    expect(eventCalls()[3][2]).toMatchObject({ [PARAMS.questionId]: ids[0] })
  })

  it('injects the gtag bootstrap exactly once per page load', async () => {
    const { analytics } = await freshAnalytics({ VITE_GA_MEASUREMENT_ID: 'G-TEST-ID' })

    analytics.gameStart('solo', 1, 10)
    analytics.questionShown('geo-0001', 'geography')

    expect(document.querySelectorAll('script[src*="googletagmanager"]')).toHaveLength(1)
  })
})
