// Client-side Google Analytics 4 via the canonical gtag snippet. The
// measurement ID is baked in at build time from VITE_GA_MEASUREMENT_ID (same
// pattern as __APP_VERSION__); when it is absent every function below is a
// no-op, no script tag is injected and no network request is made — the
// offline acceptance criteria keep passing. Loaded async, never blocks the
// game; failures (offline, blocked, ad-blocker) are swallowed.
//
// SPEC section 3 was amended (2026-10-19) to allow client-side analytics:
// owner approval for usage counts, question IDs and per-question
// correct/incorrect counts. No backend, no accounts, no cookies beyond what
// GA4 sets for its own measurement.
//
// Consent (decision 2026-12-14, option B, EU/Quebec): opt-in. gtag is not
// loaded and nothing is sent until the visitor taps Accept on the consent
// banner (src/components/ConsentBanner.vue). Declining, or ignoring the
// banner, keeps analytics off. Events that happen before an Accept are
// dropped, not queued. The choice is stored in localStorage under
// CONSENT_KEY; it is read at call time, so a later Decline stops events
// without a reload.

export const CONSENT_KEY = 'quizzy.analytics-consent'

type Consent = 'granted' | 'denied'

// Session fallback when localStorage is unavailable (private mode, quota):
// the choice then holds until the page is closed.
let memoryConsent: Consent | null = null

function storedConsent(): Consent | null {
  try {
    const raw = window.localStorage.getItem(CONSENT_KEY)
    if (raw === 'granted' || raw === 'denied') return raw
  } catch {
    // fall through to the session fallback
  }
  return memoryConsent
}

function writeConsent(value: Consent): void {
  memoryConsent = value
  try {
    window.localStorage.setItem(CONSENT_KEY, value)
  } catch {
    // Storage unavailable: the session fallback above keeps the choice.
  }
}

interface GtagParams {
  [key: string]: string | number | boolean | undefined
}

interface WindowWithGtag extends Window {
  dataLayer?: unknown[]
  gtag?: (...args: unknown[]) => void
  google_tag_manager?: unknown
}

const MEASUREMENT_ID = import.meta.env.VITE_GA_MEASUREMENT_ID as string | undefined

let initialized = false

// Inject the gtag bootstrap exactly once, async and non-blocking. Safe to
// call repeatedly; only the first call does anything. Without a measurement
// ID, or without an Accept on record, nothing is injected and the flag stays
// unset so a later Accept can still load it.
function load(): void {
  if (initialized || !MEASUREMENT_ID || storedConsent() !== 'granted') return
  initialized = true
  const w = window as WindowWithGtag
  w.dataLayer = w.dataLayer || []
  // gtag() queues its arguments object onto dataLayer; works before the
  // script arrives. MUST push the arguments object, never a real array:
  // gtm.js treats Arguments-form entries as gtag commands and silently
  // ignores array-form ones (events never reach Google).
  w.gtag = function gtag(this: unknown[]) {
    // eslint-disable-next-line prefer-rest-params -- MUST be the arguments object (see note above)
    w.dataLayer!.push(arguments as unknown as unknown[])
  }
  w.gtag('js', new Date())
  w.gtag('config', MEASUREMENT_ID, {
    // No cookie deprecation flags needed for a plain GA4 property; keep
    // transport beats non-blocking so the game never waits on analytics.
    transport_type: 'beacon',
  })
  const script = document.createElement('script')
  script.async = true
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(MEASUREMENT_ID)}`
  document.head.appendChild(script)
}

// Generic event push. No-op when analytics is disabled or the gtag queue is
// missing (script blocked) — analytics failures must never break the game.
function event(name: string, params: GtagParams = {}): void {
  if (!MEASUREMENT_ID || storedConsent() !== 'granted') return
  const w = window as WindowWithGtag
  if (typeof w.gtag !== 'function') return
  try {
    w.gtag('event', name, params)
  } catch {
    // never let analytics break the game
  }
}

// Canonical GA4 event and param names (SPEC section 3 telemetry list), kept
// as constants so a rename or a typo at a call site is a compile error and a
// test failure instead of silent data loss in the reports.
// analytics.test.ts pins both the constant values and what the functions
// actually emit.
export const EVENTS = {
  gameStart: 'game_start',
  gameResume: 'game_resume',
  pageView: 'page_view',
  questionShown: 'question_shown',
  questionAnswered: 'question_answered',
  shareTapped: 'share_tapped',
} as const

export const PARAMS = {
  mode: 'mode',
  players: 'players',
  questionCount: 'question_count',
  round: 'round',
  pageTitle: 'page_title',
  pageLocation: 'page_location',
  questionId: 'question_id',
  category: 'category',
  correct: 'correct',
  playerSeat: 'player_seat',
  resultVariant: 'result_variant',
  method: 'method',
  outcome: 'outcome',
} as const

// A game started (Starter "Start" or game-over rematch): the basic usage
// count the owner asked for. Params tell which mode and how many players.
function gameStart(mode: string, players: number, count: number): void {
  load()
  event(EVENTS.gameStart, {
    [PARAMS.mode]: mode,
    [PARAMS.players]: players,
    [PARAMS.questionCount]: count,
  })
}

// An interrupted game was resumed from the Starter. Loads gtag like
// gameStart (after a reload nothing is loaded yet, and every later event
// would be dropped) without counting a second game_start.
function gameResume(mode: string, players: number, round: number): void {
  load()
  event(EVENTS.gameResume, {
    [PARAMS.mode]: mode,
    [PARAMS.players]: players,
    [PARAMS.round]: round,
  })
}

// Virtual page_view on a screen transition (intro → game board → game over,
// back to the menu). No URL change, no history entry, no router — GA4 page
// reports read these so the owner can see how far visitors get. The real
// page_view fires once per full load; these mark in-app screens.
// page_location carries a fictional path segment (standard SPA
// virtual-pageview pattern): GA4's Pages dimension is page_path, and it
// strips #fragments when deriving it, so a #screen fragment would collapse
// every screen to one path in the report. The browser URL is untouched —
// only the event parameter differs.
function pageView(screen: string): void {
  event(EVENTS.pageView, {
    [PARAMS.pageTitle]: screen,
    [PARAMS.pageLocation]: `${window.location.origin}${window.location.pathname}${screen}`,
  })
}

// GA4 silently truncates event parameter values at 100 characters. Long
// custom-bank question ids would therefore all collapse onto their shared
// 100-character prefix and mis-bucket the per-question counts (issue #51).
// Clamped at this boundary: keep a recognizable prefix of the id and append
// a short deterministic hash of the FULL id, so distinct long ids stay
// distinct buckets and the total stays within the limit.
const MAX_QUESTION_ID_LENGTH = 100

function clampQuestionId(id: string): string {
  if (id.length <= MAX_QUESTION_ID_LENGTH) return id
  // 31-bit djb2-style hash; deterministic across reloads and devices.
  let hash = 5381
  for (let i = 0; i < id.length; i++) {
    hash = (Math.imul(hash, 33) + id.charCodeAt(i)) | 0
  }
  const suffix = (hash >>> 0).toString(36)
  return `${id.slice(0, MAX_QUESTION_ID_LENGTH - suffix.length - 1)}-${suffix}`
}

// A question was shown to players (question IDs, per the backlog telemetry
// list). Skipped questions never get this event — they are not played.
function questionShown(questionId: string, category: string): void {
  event(EVENTS.questionShown, {
    [PARAMS.questionId]: clampQuestionId(questionId),
    [PARAMS.category]: category,
  })
}

// A player's answer was scored (per-question correct/incorrect counts).
// Quizmaster: one event per marked player at Next. Pass-and-play: one event
// per recorded choice. Solo: one event. Identifies the player by seat
// number (1-4), never by name: names are free text users type on the
// device and must not leave it.
function questionAnswered(questionId: string, correct: boolean, mode: string, playerSeat?: number): void {
  event(EVENTS.questionAnswered, {
    [PARAMS.questionId]: clampQuestionId(questionId),
    [PARAMS.correct]: correct,
    [PARAMS.mode]: mode,
    [PARAMS.playerSeat]: playerSeat,
  })
}

// The player tapped Share on the game-over modal (SPEC section 3 telemetry
// amendment, 2026-12-13). One event per tap, fired when the attempt settles
// so the outcome is real: a cancelled share sheet still counts the tap
// (outcome "cancelled"), the success bar reads "completed". method says
// which channel carried (or tried to carry) the text: share_sheet,
// clipboard, or text_fallback (the selectable-text terminal fallback).
// result_variant splits solo from multiplayer games. Player-typed names
// never travel as params — they live only in the user-composed share text
// the player previews before sending.
type ShareVariant = 'solo' | 'multiplayer'
type ShareMethod = 'share_sheet' | 'clipboard' | 'text_fallback'
type ShareOutcome = 'completed' | 'cancelled' | 'fallback'

function shareTapped(variant: ShareVariant, method: ShareMethod, outcome: ShareOutcome): void {
  event(EVENTS.shareTapped, {
    [PARAMS.resultVariant]: variant,
    [PARAMS.method]: method,
    [PARAMS.outcome]: outcome,
  })
}

export const analytics = {
  gameStart,
  gameResume,
  pageView,
  questionShown,
  questionAnswered,
  shareTapped,
}

// Consent for the consent banner. needed() is true only when GA is configured
// (a build with a measurement ID) and the visitor has not chosen yet.
// grant() records the choice and loads gtag now, so the page_view GA sends on
// config covers the current screen. deny() records the choice and sends
// nothing from here on.
export const consent = {
  needed(): boolean {
    return Boolean(MEASUREMENT_ID) && storedConsent() === null
  },
  grant(): void {
    writeConsent('granted')
    load()
  },
  deny(): void {
    writeConsent('denied')
  },
}
