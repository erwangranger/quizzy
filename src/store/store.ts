import { defineStore, getActivePinia, type Pinia } from 'pinia'
import type { Category, Difficulty, Lang, Question } from '../questions/schema'
import { validateQuestion } from '../questions/schema'
import {
  countDrawable,
  drawQuestions,
  drawTieBreakQuestion,
  getCategories,
  resetSeenQuestions,
} from '../questions/questionBank'
import { loadBundledBank } from '../questions/bundled'
import { analytics } from '../analytics'
import { setLocale, t, restoreLang } from '../locales'
import { clearNightStorage, recordGame, type NightSession } from '../night'

export interface Choice {
  text: string
  answer: boolean
  letter: 'A' | 'B' | 'C' | 'D' | 'E'
  classes: { correct: boolean; incorrect: boolean }
}

export interface GameQuestion extends Question {
  choices: Choice[]
}

export interface ScoreHistory {
  correct: boolean
  incorrect: boolean
  category?: Category
}

export interface Player {
  name: string
  score: { history: ScoreHistory[]; total: number }
}

export type GameMode = 'solo' | 'quizmaster' | 'pass-and-play'

export interface GameSetup {
  lang: Lang
  categories: Category[]
  count: number
  difficulty?: Difficulty
  players: number
  hideChoices: boolean
  weightByDifficulty: boolean
}

// Wake Lock API is absent in jsdom and older Safari; the game is a no-op there.
interface WakeLockSentinel {
  release(): Promise<void>
}
interface WakeLockApi {
  wakeLock?: { request(type: 'screen'): Promise<WakeLockSentinel> }
}

function getWakeLock(): WakeLockApi['wakeLock'] {
  const nav = navigator as WakeLockApi
  return nav.wakeLock
}

// Browsers release the WakeLockSentinel whenever the tab is hidden (app
// switch, phone lock) or the screen locks; the sentinel goes inert without
// the game knowing (#142). One listener per document re-requests the lock
// when the board is visible again. Installed on the first requestWakeLock()
// (a quizmaster game start or resume); the handler resolves whichever store
// is active at event time, so a fresh store never reacts through stale state.
const wakeLockDocs = new WeakSet<Document>()

function onWakeLockVisibilityChange() {
  if (document.visibilityState !== 'visible') return
  const pinia = getActivePinia()
  if (!pinia) return
  const store = useGameStore(pinia)
  // Re-acquire only for a live quizmaster board: game over released the
  // lock on purpose, and a menu/intro view has no game to keep awake.
  if (store.mode !== 'quizmaster' || store.isGameOver) return
  if (store.currentView !== 'app-game-board') return
  void store.requestWakeLock()
}

function ensureWakeLockVisibilityListener() {
  if (typeof document === 'undefined') return
  if (wakeLockDocs.has(document)) return
  wakeLockDocs.add(document)
  document.addEventListener('visibilitychange', onWakeLockVisibilityChange)
}

interface State {
  aboutShow: boolean
  currentView: string
  questions: GameQuestion[]
  isGameOver: boolean
  isPaused: boolean
  round: number
  players: Player[]
  mode: GameMode
  answering: number // pass-and-play: index of the player answering this round
  playerChoices: (Choice | undefined)[] // pass-and-play: choice per player this round
  revealed: boolean // reveal shown for the current round
  marks: boolean[] // quizmaster: which players were right this round
  hiddenChoices: boolean // quizmaster open-answer play: choices hidden until reveal
  starPower: boolean
  setup: GameSetup
  poolReset: boolean
  wakeLockSentinel: WakeLockSentinel | null
  // Night totals (t_1602af19): the live night session as of the last game
  // over (standings source for the modal), and the frozen session after the
  // host ends the night (crowning source). null when there is no night;
  // storage in src/night.ts is the durable copy across reloads.
  night: NightSession | null
  nightEnded: NightSession | null
  // Quizmaster game over with several teams sharing rank 1: one extra
  // question drawn outside the played pool, shown in the game-over modal
  // for the host to read aloud. Null in every other situation (untied
  // game, pass-and-play, or a pool with nothing left to draw).
  tieBreak: GameQuestion | null
  // Bumped when a custom bank loads at runtime (Starter paste/upload): the
  // bank lives outside pinia's reactivity, so derived getters that read it
  // (categories) need a reactive nudge to recompute.
  bankEpoch: number
  // A language's question bank is being fetched (Start waits on it), or the
  // latest fetch failed (the Starter offers a retry).
  bankLoading: boolean
  bankError: boolean
}

// Counts bank loads so only the most recent one owns the loading flags: a
// switch to another language while a fetch is in flight must not clear the
// flag the newer fetch still needs.
let bankRequest = 0

// Roster caps. MAX_PLAYERS is the overall cap and applies to quizmaster
// games: a hosted quiz night runs up to 8 teams that answer on paper, so the
// roster can hold them. PASS_AND_PLAY_MAX caps the shared-phone modes (solo
// and pass-and-play) at four: those answers happen on this device, where
// name rows and dot rows stop being usable past four.
export const MAX_PLAYERS = 8
export const PASS_AND_PLAY_MAX = 4

const PLAYERS_KEY = 'quizzy.player-names'
const SAVED_GAME_KEY = 'quizzy.saved-game'
// Bump when the saved shape changes: an older save is discarded, not migrated.
const SAVED_GAME_VERSION = 1

// Everything needed to put an interrupted game back exactly where it was.
export interface SavedGame {
  version: number
  questions: GameQuestion[]
  round: number
  players: Player[]
  mode: GameMode
  setup: GameSetup
  answering: number
  playerChoices: (Choice | null)[] // JSON has no undefined: holes become null
  revealed: boolean
  marks: boolean[]
  hiddenChoices: boolean
  isPaused: boolean
  poolReset: boolean
}

// Seeded Fisher-Yates: same question id → same choice order in every instance,
// so the correct answer's letter (A–E) is stable across players, devices and
// locales (fr ids normalize to their en pairing by dropping "-fr"). Rotation
// across questions comes from the id-hash seed, not from Math.random.
function seededShuffle<T>(items: T[], seedText: string): T[] {
  // FNV-1a folds the seed text to a starting state…
  let s = 0x811c9dc5
  for (let i = 0; i < seedText.length; i++) {
    s ^= seedText.charCodeAt(i)
    s = Math.imul(s, 0x01000193)
  }
  s ^= s >>> 16
  s = Math.imul(s, 0x7feb352d)
  s ^= s >>> 15
  s = Math.imul(s, 0x846ca68b)
  s ^= s >>> 16
  // …and mulberry32 drives the draws.
  const next = () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const arr = [...items]
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1))
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
  }
  return arr
}
const LETTERS = ['A', 'B', 'C', 'D', 'E'] as const

// Pending end-of-animation timer for starPowerOn. Kept outside reactive state
// so a re-trigger or resetGame can cancel it instead of leaking it.
let starPowerTimer: ReturnType<typeof setTimeout> | null = null
function clearStarPowerTimer() {
  if (starPowerTimer !== null) {
    clearTimeout(starPowerTimer)
    starPowerTimer = null
  }
}

// One drawn bank question → the game's shape: choices shuffled with the
// seeded Fisher-Yates (seed on the id) so the correct answer keeps its
// letter across players, devices and locales. Shared by the game draw and
// the game-over tie-break draw, which must render like any other question.
function toGameQuestion(q: Question): GameQuestion {
  // Paired en/fr translations (id vs id with "-fr-") produce the same
  // order, so the correct answer keeps its letter in both locales.
  const ordered = seededShuffle(
    [q.correct_answer, ...q.incorrect_answers],
    q.lang === 'fr' ? q.id.replace('-fr-', '-') : q.id,
  )
  const choices: Choice[] = ordered.map((text, index) => ({
    text,
    answer: text === q.correct_answer,
    letter: LETTERS[index],
    classes: { correct: false, incorrect: false },
  }))
  return { ...q, choices }
}

// Boot restore as a store-level API (kept from the github-side #23 fix; the
// absorbed ui-issues regression pins it). Thin wrapper over the locales
// boot-restore: validation and the persisted key live there (storedLang /
// LANG_KEY in src/locales), persistence happens in setLocale. The app boot
// path in main.ts uses restoreLang() + setSetup directly; A resumed game
// overrides the restored language with its own in resumeGame.
export function restoreLanguage(pinia?: Pinia): void {
  const lang = restoreLang()
  if (lang !== 'en') useGameStore(pinia).setSetup({ lang })
}

// Saved player names from localStorage, wrapped so the game still works when
// storage is unavailable (private mode, quota). Missing names fall back to the
// localized defaults ("Player 1".."Player 4" / "Joueur 1".."Joueur 4"), in
// sync with the 'player.default' locale keys.
function loadPlayerNames(count: number): Player[] {
  const fallback = Array.from({ length: count }, (_, i) => t('player.default', { n: i + 1 }))
  // Positional: a blank or non-string entry keeps its slot and takes that
  // slot's default. Filtering blanks out first would shift later names left.
  let names: unknown[] = []
  try {
    const raw = window.localStorage.getItem(PLAYERS_KEY)
    const parsed: unknown = raw ? JSON.parse(raw) : []
    names = Array.isArray(parsed) ? parsed : []
  } catch {
    names = []
  }
  return Array.from({ length: count }, (_, i) => {
    const saved = names[i]
    const name = typeof saved === 'string' && saved.trim() !== '' ? saved : fallback[i]
    return {
      name,
      score: { history: [] as ScoreHistory[], total: 0 },
    }
  })
}

function savePlayerNames(players: Player[]): void {
  try {
    window.localStorage.setItem(PLAYERS_KEY, JSON.stringify(players.map((p) => p.name)))
  } catch {
    // storage unavailable: names simply won't persist
  }
}

// The saved game from localStorage, or null when there is none, it is from an
// incompatible version, or it is corrupt (discarded silently; the game must
// work when storage is unavailable).
export function peekSavedGame(): SavedGame | null {
  try {
    const raw = window.localStorage.getItem(SAVED_GAME_KEY)
    if (!raw) return null
    const data = JSON.parse(raw) as Partial<SavedGame> | null
    if (
      !data ||
      data.version !== SAVED_GAME_VERSION ||
      !Array.isArray(data.questions) ||
      data.questions.length === 0 ||
      !Number.isInteger(data.round) ||
      data.round! < 0 ||
      data.round! >= data.questions.length ||
      !Array.isArray(data.players) ||
      data.players.length === 0 ||
      !data.players.every((p) => typeof p?.name === 'string' && Array.isArray(p.score?.history)) ||
      !['solo', 'quizmaster', 'pass-and-play'].includes(data.mode as string) ||
      !data.setup ||
      !Array.isArray(data.playerChoices) ||
      !Array.isArray(data.marks) ||
      !data.questions.every((q) => Array.isArray(q?.choices)) ||
      // Shape checks above do not vet question content: a hand-edited or
      // corrupt question (3 distractors, empty text) would reach the reveal.
      // Discard the whole save rather than resume a game with a broken item.
      !data.questions.every((q) => validateQuestion(q).length === 0)
    ) {
      clearSavedGame()
      return null
    }
    return data as SavedGame
  } catch {
    clearSavedGame()
    return null
  }
}

function writeSavedGame(game: SavedGame): void {
  try {
    window.localStorage.setItem(SAVED_GAME_KEY, JSON.stringify(game))
  } catch {
    // storage unavailable: the game simply can't be resumed
  }
}

function clearSavedGame(): void {
  try {
    window.localStorage.removeItem(SAVED_GAME_KEY)
  } catch {
    // ignore
  }
}

// Saved games are parsed JSON: every field can hold any value at runtime no
// matter what the SavedGame types say. A hand-edited or corrupt lang would
// reach setLocale verbatim and crash the next t() call (there is no message
// dictionary for an unknown locale), so the restore accepts only the shipped
// locales and keeps the store's current lang otherwise: a lang typo must not
// cost the player their saved game.
function isLang(value: unknown): value is Lang {
  return value === 'en' || value === 'fr'
}

// Drop setup categories the current pool cannot supply. A save restored on a
// later visit (resumeGame) or a rematch after a custom-bank game (newGame,
// startGame) can carry 'custom' — or any category absent from the pool as it
// exists now — into a session where the bank module is empty: the Starter
// then shows nothing selected while setup.categories still filters the draw
// to a zero-question category, and Start silently bounces back to the intro.
function sanitizeSetupCategories(setup: GameSetup): void {
  const available = new Set(getCategories(setup.lang))
  setup.categories = setup.categories.filter((c) => available.has(c))
}

export const useGameStore = defineStore('game', {
  state: (): State => ({
    aboutShow: false, // Show or hide About menu
    currentView: 'app-intro',
    questions: [], // current list of questions in game
    isGameOver: false, // game state
    isPaused: false,
    round: 0, // round counter, starts at 0, ends at setup.count - 1
    players: loadPlayerNames(1),
    mode: 'solo',
    answering: 0, // pass-and-play: index of the player currently answering
    playerChoices: [], // pass-and-play: choice per player this round
    revealed: false, // reveal screen shown for the current round
    marks: [], // quizmaster: who was right this round
    hiddenChoices: false, // choices hidden until reveal (quizmaster open-answer play)
    starPower: false, // show starPower animation
    setup: {
      lang: 'en',
      categories: [],
      count: 10,
      difficulty: undefined,
      players: 1,
      hideChoices: false,
      weightByDifficulty: false,
    },
    poolReset: false, // seen-question pool was exhausted on the last draw
    wakeLockSentinel: null,
    night: null, // live night session (set at game over, cleared on end/discard)
    nightEnded: null, // frozen standings after End Night, for the crowning view
    tieBreak: null,
    bankEpoch: 0,
    bankLoading: false,
    bankError: false,
  }),
  getters: {
    // Solo when exactly one player is on the roster; the mode follows the
    // player count (see setSetup), so existing store.solo readers keep working.
    solo: (state) => state.players.length === 1,
    // Competition ranking (1, 1, 3...): players sorted by total, ties share a rank.
    // The tie resolution must chain through the accumulator: copying the raw
    // previous entry's rank leaves a 0 on every tied entry after the second
    // (a 3+ way tie rendered "1, 1, 0, 0...", routine with 8 quizmaster
    // teams, latent with 4).
    ranking: (state) => {
      const sorted = [...state.players].sort((a, b) => b.score.total - a.score.total)
      return sorted
        .map((player, i) => ({
          player,
          rank: i > 0 && player.score.total === sorted[i - 1].score.total ? 0 : i + 1,
        }))
        .reduce<{ player: Player; rank: number }[]>((resolved, entry) => {
          resolved.push({
            player: entry.player,
            rank: entry.rank === 0 ? (resolved[resolved.length - 1]?.rank ?? entry.rank) : entry.rank,
          })
          return resolved
        }, [])
    },
    // Correct answers per player, keyed by category. Each history row is
    // stamped with the drawn question's category at score time, so answers
    // credit their own category even when earlier rounds were skipped.
    categoryBreakdown: (state) => {
      return state.players.map((player) => {
        const counts: Partial<Record<Category, number>> = {}
        player.score.history.forEach((entry) => {
          if (entry.correct && entry.category) {
            counts[entry.category] = (counts[entry.category] ?? 0) + 1
          }
        })
        return counts
      })
    },
    // Rounds actually played (answers recorded): skipped questions are
    // excluded, so "7/10 correct" means 7 of the 7 questions played.
    answeredTotal: (state) => {
      if (state.players.length === 0) return state.questions.length
      return Math.max(...state.players.map((p) => p.score.history.length))
    },
    // Reads the bank-derived category list. bankEpoch is touched only to
    // register the reactive dep: getCategories() also reads the custom bank,
    // which changes at runtime (Starter paste/upload) without pinia knowing.
    categories: (state) => {
      void state.bankEpoch
      return getCategories(state.setup.lang)
    },
    // Whether the current setup can supply at least one question (pure
    // preview via countDrawable, no seen-pool writes). Drives the Starter's
    // Start button and its no-match message. bankEpoch is read for the same
    // reason as the categories getter: the custom bank is outside pinia.
    hasQuestions: (state) => {
      void state.bankEpoch
      return (
        countDrawable({
          lang: state.setup.lang,
          categories: state.setup.categories,
          difficulty: state.setup.difficulty,
        }) > 0
      )
    },
  },
  actions: {
    // Call after setCustomBank() at runtime: recomputes bank-derived getters.
    noteBankChanged() {
      this.bankEpoch += 1
    },
    // Fetches one language's question bank (memoized: a loaded language
    // returns at once) and recomputes the bank-derived getters. Failures set
    // bankError instead of throwing, so the Starter can offer a retry.
    async loadBank(lang: Lang): Promise<void> {
      const request = ++bankRequest
      this.bankLoading = true
      this.bankError = false
      try {
        await loadBundledBank(lang)
      } catch (e) {
        console.warn(`question bank (${lang}) failed to load: ${(e as Error).message}`)
        if (request === bankRequest) this.bankError = true
      } finally {
        if (request === bankRequest) this.bankLoading = false
        this.noteBankChanged()
      }
    },
    // Points the current round will add for one player, so the reveal screen
    // can show the score including the answer just given. Scoring itself
    // still happens in next(), since quizmaster marks stay editable until then.
    pendingPoints(index: number): number {
      if (!this.revealed) return 0
      const question = this.questions[this.round]
      const points = this.setup.weightByDifficulty && question ? question.difficulty : 1
      if (this.mode === 'quizmaster') return this.marks[index] ? points : 0
      return this.playerChoices[index]?.answer ? points : 0
    },
    aboutToggle() {
      this.aboutShow = !this.aboutShow
    },
    setMultiplayerMode(mode: 'quizmaster' | 'pass-and-play') {
      if (this.players.length < 2) return
      // Pass-and-play shares one phone: above its cap the switch is refused
      // (the Starter disables the button; rosters are never silently
      // trimmed to make the mode fit).
      if (mode === 'pass-and-play' && this.setup.players > PASS_AND_PLAY_MAX) return
      this.mode = mode
    },
    setSetup(payload: Partial<GameSetup>) {
      const playersChanged = payload.players !== undefined && payload.players !== this.setup.players
      const langChanged = payload.lang !== undefined && payload.lang !== this.setup.lang
      Object.assign(this.setup, payload)
      if (payload.lang) setLocale(payload.lang)
      // A new language brings its question bank in (only that language's files
      // are fetched). Start waits on bankLoading until it lands.
      if (langChanged && payload.lang) void this.loadBank(payload.lang)
      if (playersChanged) {
        const count = this.setup.players
        // Mode follows the player count: one player is solo, two or more
        // default to pass-and-play; an explicit multiplayer choice is kept.
        if (count === 1) {
          this.mode = 'solo'
        } else if (this.mode === 'solo') {
          this.mode = 'pass-and-play'
        }
        // The shared-phone modes stop at PASS_AND_PLAY_MAX: above the cap
        // only quizmaster can play (teams answer on paper), so a roster
        // grown past the cap is lifted out of pass-and-play. This runs
        // after the solo branch on purpose: solo → 6 players passes through
        // pass-and-play and lands on quizmaster in the same call.
        if (count > PASS_AND_PLAY_MAX && this.mode === 'pass-and-play') {
          this.mode = 'quizmaster'
        }
        this.players = loadPlayerNames(count)
      }
    },
    renamePlayer(index: number, name: string) {
      const player = this.players[index]
      if (!player) return
      player.name = name
      savePlayerNames(this.players)
    },
    isPassAndPlay() {
      return this.mode === 'solo' || this.mode === 'pass-and-play'
    },
    // Mark who answered correctly in quizmaster mode (toggle button state)
    toggleMark(index: number) {
      this.marks[index] = !this.marks[index]
      this.saveGame()
    },
    // Reveal the answer for this round: quizmaster button, or automatic once
    // the last pass-and-play player has answered.
    revealAnswer() {
      this.hiddenChoices = false
      this.styleButtons()
      this.pauseGame('pause')
      this.revealed = true
      if (this.mode === 'quizmaster') {
        this.marks = this.players.map(() => false)
      }
      this.saveGame()
    },
    // Record the answering player's choice in pass-and-play. Between players
    // the phone is paused so the interstitial can cover the board; the last
    // player goes straight to the reveal.
    answer(choice: Choice) {
      this.styleButtons()
      this.playerChoices[this.answering] = choice
      if (choice.answer) this.starPowerOn()
      if (this.answering < this.players.length - 1) {
        this.answering += 1
        // Wipe button feedback before the interstitial fades in, so the
        // next player cannot glimpse the correct answer mid-fade
        const current = this.questions[this.round]
        if (current) {
          current.choices.forEach((el) => {
            el.classes = { correct: false, incorrect: false }
          })
        }
        // Pause for the pass-the-phone interstitial
        this.pauseGame('pause')
      } else {
        this.revealAnswer()
      }
      this.saveGame()
    },
    // Ready pressed on the pass-the-phone interstitial: hand the phone
    // over; feedback was already wiped in answer() before the fade-in.
    readyNext() {
      this.pauseGame()
      this.saveGame()
    },
    // Score one player's answer. Zero-point answers still record history so
    // every player's score dots stay aligned with the question count. The
    // drawn question's category is stamped on the row so the breakdown
    // credits each answer to its own category even when earlier rounds
    // were skipped (history index no longer maps to questions[i]).
    score(index: number, points: number) {
      const player = this.players[index]
      if (!player) return
      const category = this.questions[this.round]?.category
      analytics.questionAnswered(this.questions[this.round]?.id ?? '', points > 0, this.mode, index + 1)
      if (points > 0) {
        player.score.history.push({ correct: true, incorrect: false, category })
        player.score.total += points
      } else {
        player.score.history.push({ correct: false, incorrect: true, category })
      }
      this.saveGame()
    },
    // Score the finished round. Quizmaster: marked players earn points
    // (weighting per player from the drawn question's difficulty).
    // Pass-and-play: every recorded choice is scored.
    scoreRound() {
      const question = this.questions[this.round]
      const points = this.setup.weightByDifficulty && question ? question.difficulty : 1
      if (this.mode === 'quizmaster') {
        this.players.forEach((_, i) => {
          this.score(i, this.marks[i] ? points : 0)
        })
      } else {
        this.players.forEach((_, i) => {
          const choice = this.playerChoices[i]
          if (choice) {
            this.score(i, choice.answer ? points : 0)
            this.playerChoices[i] = undefined
          }
        })
      }
    },
    // Skip the current round: no one answers or scores, and no history row
    // is recorded — skipped questions are excluded from the game-over total
    // ("7/10" means 7 of the questions actually played) and from the dots.
    skipRound() {
      // The game-over modal is up: there is no round left to skip.
      if (this.isGameOver) return
      if (this.round === this.questions.length - 1) {
        this.isGameOver = true
        clearSavedGame()
        this.recordNight()
        this.releaseWakeLock()
        this.prepareTieBreak()
      } else {
        this.incrementRound()
      }
    },
    // Score the round and move on. The game ends after the last question's
    // reveal, so game-over handling lives here and in skipRound.
    next() {
      // The game-over modal is up: this round was already scored. next() set
      // isGameOver without advancing, so marks, revealed and playerChoices
      // survive on the covered board; a second Enter on the (hidden) Next
      // button would re-score the final round (doubled totals, duplicate
      // history rows and duplicate question_answered events).
      if (this.isGameOver) return
      this.scoreRound()
      if (this.mode === 'quizmaster' && this.marks.some((marked) => marked)) {
        this.starPowerOn()
      }
      if (this.round === this.questions.length - 1) {
        this.isGameOver = true
        clearSavedGame()
        this.recordNight()
        this.releaseWakeLock()
        this.prepareTieBreak()
      } else {
        this.incrementRound()
      }
    },
    // Quizmaster game over with several teams sharing rank 1: a hosted
    // night needs a winner, so draw ONE tie-break question from outside the
    // played pool (never a question this game used) for the host to read
    // aloud while the tied teams answer on paper. The scores and the shared
    // rank stay untouched: the host calls the winner. Pass-and-play keeps
    // the plain shared-rank display, and so does a pool with nothing left
    // to draw (tieBreak stays null and the modal shows the tie as-is).
    prepareTieBreak() {
      this.tieBreak = null
      if (this.mode !== 'quizmaster') return
      if (this.ranking.filter((entry) => entry.rank === 1).length < 2) return
      const drawn = drawTieBreakQuestion({
        lang: this.setup.lang,
        categories: this.setup.categories,
        difficulty: this.setup.difficulty,
        excludeIds: this.questions.map((q) => q.id),
      })
      if (!drawn) return
      this.tieBreak = toGameQuestion(drawn)
    },
    incrementRound() {
      this.round += 1
      this.answering = 0
      this.playerChoices = []
      this.revealed = false
      this.marks = []
      this.hiddenChoices = this.setup.hideChoices && this.mode === 'quizmaster'
      this.pauseGame()
      this.trackQuestionShown()
      this.saveGame()
    },
    // Persist the in-progress game so a swipe-away, phone call or OS tab kill
    // can be resumed from the Starter. Skipped once the game is over.
    saveGame() {
      if (this.isGameOver || this.questions.length === 0) return
      writeSavedGame({
        version: SAVED_GAME_VERSION,
        questions: this.questions,
        round: this.round,
        players: this.players,
        mode: this.mode,
        setup: this.setup,
        answering: this.answering,
        playerChoices: Array.from(this.playerChoices, (c) => c ?? null),
        revealed: this.revealed,
        marks: Array.from(this.marks, (m) => !!m),
        hiddenChoices: this.hiddenChoices,
        isPaused: this.isPaused,
        poolReset: this.poolReset,
      })
    },
    // Restore a saved game and go straight to the board. Returns false when
    // there is nothing valid to resume. game_resume instead of game_start (the
    // game began earlier); question_shown fires again for the restored question.
    resumeGame(): boolean {
      const saved = peekSavedGame()
      if (!saved) return false
      this.questions = saved.questions
      this.round = saved.round
      this.players = saved.players
      this.mode = saved.mode
      const currentLang = this.setup.lang
      this.setup = { ...this.setup, ...saved.setup }
      if (!isLang(saved.setup.lang)) {
        this.setup.lang = currentLang
      }
      setLocale(this.setup.lang)
      // The save can carry categories the current pool no longer has (a
      // custom bank that is not loaded in this visit, an older category
      // list): drop them so the next Start draws real questions.
      sanitizeSetupCategories(this.setup)
      this.answering = saved.answering
      this.playerChoices = saved.playerChoices.map((c) => c ?? undefined)
      this.revealed = saved.revealed
      this.marks = saved.marks
      this.hiddenChoices = saved.hiddenChoices
      this.isPaused = saved.isPaused
      this.poolReset = saved.poolReset
      this.tieBreak = null
      this.isGameOver = false
      this.currentView = 'app-game-board'
      this.requestWakeLock()
      analytics.gameResume(this.mode, this.players.length, this.round + 1)
      this.trackQuestionShown()
      return true
    },
    // Fold the finished game into the night session (night totals feature).
    // Called from next() and skipRound(), the only two spots that set
    // isGameOver. recordGame() folds into the stored night when one is live
    // and the roster size matches, or seeds a fresh night otherwise; the
    // modal renders standings from this state, storage holds the durable copy.
    // Solo game-overs stop here: nights are a multiplayer thing, so a solo
    // game neither seeds a night nor folds into a stored one, and no
    // quizzy.night-session is written (the modal hides the block in solo).
    // Stale storage from a previous multiplayer night is left alone: the
    // 12-hour staleness rule and the roster reseed already handle it.
    recordNight() {
      if (this.solo) return
      // A crowning left over from a previous End Night must not survive a
      // newly recorded game: the new game-over owns the standings view.
      this.nightEnded = null
      this.night = recordGame(this.players.map((p) => ({ name: p.name, total: p.score.total })))
    },
    // End Night on the game-over modal: freeze the final standings for the
    // crowning view and clear the session, so the next game starts a new
    // night. Idempotent: with no live night it only clears storage.
    endNight() {
      if (this.night) {
        this.nightEnded = this.night
      }
      this.night = null
      clearNightStorage()
    },
    // The game-over modal's New Game starts a new night (proposal: rematch
    // continues the night, a new game starts one): drop the session without
    // crowning. Escape-dismiss and the mid-game Main Menu intentionally do
    // NOT call this: a mere dismiss must not destroy the running standings.
    discardNight() {
      this.night = null
      this.nightEnded = null
      clearNightStorage()
    },
    // Quizmaster mode keeps the screen awake for the whole game (Screen Wake
    // Lock API; no-op where unsupported, e.g. jsdom or older Safari). Also
    // arms the visibilitychange re-acquire listener: the browser silently
    // drops the sentinel when the tab is hidden, and the lock must come back
    // when the board is visible again.
    async requestWakeLock() {
      if (this.mode !== 'quizmaster') return
      ensureWakeLockVisibilityListener()
      try {
        const wakeLock = getWakeLock()
        this.wakeLockSentinel = wakeLock ? await wakeLock.request('screen') : null
      } catch {
        // Wake Lock unsupported or denied: the game still works
      }
    },
    async releaseWakeLock() {
      try {
        await this.wakeLockSentinel?.release()
      } catch {
        // ignore
      }
      this.wakeLockSentinel = null
    },
    newGame() {
      this.isGameOver = false
      this.currentView = 'app-intro'
      // Keep the play-mode setup (mode, player count) so "Main Menu" / "New
      // Game" returns to the Starter as configured; names persist in storage.
      this.players = loadPlayerNames(this.setup.players)
      // A finished custom-bank game leaves 'custom' in the setup; without
      // the bank loaded again (installed PWA opens without ?bank=), that
      // selection filters every draw to zero questions.
      sanitizeSetupCategories(this.setup)
    },
    pauseGame(payload?: 'pause') {
      if (payload === 'pause') {
        this.isPaused = true
      } else {
        this.isPaused = false
      }
    },
    resetGame() {
      this.isGameOver = false
      this.isPaused = false
      this.questions = []
      this.round = 0
      this.answering = 0
      this.playerChoices = []
      this.revealed = false
      this.marks = []
      this.hiddenChoices = false
      this.tieBreak = null
      this.players = this.players.map((p) => ({ name: p.name, score: { history: [], total: 0 } }))
      this.poolReset = false
      // Night render state follows the board reset; storage is untouched, so
      // a rematch re-folds into the stored night at the next game over (the
      // modal's New Game discards storage separately via discardNight).
      this.night = null
      this.nightEnded = null
      clearStarPowerTimer()
      this.starPower = false
      clearSavedGame()
      this.releaseWakeLock()
    },
    starPowerOn() {
      clearStarPowerTimer()
      this.starPower = true
      starPowerTimer = setTimeout(() => {
        starPowerTimer = null
        this.starPower = false
      }, 1600)
    },
    styleButtons() {
      const current = this.questions[this.round]
      if (!current) return
      current.choices.forEach((el) => {
        if (el.answer) {
          el.classes = { correct: true, incorrect: false }
        } else {
          el.classes = { correct: false, incorrect: true }
        }
      })
    },
    // Draws questions from the local bank (bundled at build time, offline-safe)
    // and applies them to the game state. Replaces the Open Trivia DB fetch.
    startGame() {
      // The draw must never see categories the pool cannot supply (stale
      // 'custom' after a rematch without the bank, an older category list).
      sanitizeSetupCategories(this.setup)
      // Zero questions match the setup: nothing to play, so no game starts.
      // Show the Starter (app-intro hosts it) where the disabled Start and the
      // no-match message explain why; this matters for the rematch path, which
      // reaches here from a reset board. Keep any saved game and draw nothing,
      // so the seen pool is untouched.
      if (!this.hasQuestions) {
        this.currentView = 'app-intro'
        return
      }
      clearSavedGame()
      const { questions, poolReset } = drawQuestions(this.setup)
      this.poolReset = poolReset
      this.questions = questions.map(toGameQuestion)
      this.currentView = 'app-game-board'
      this.round = 0
      this.answering = 0
      this.playerChoices = []
      this.revealed = false
      this.marks = []
      this.hiddenChoices = this.setup.hideChoices && this.mode === 'quizmaster'
      this.isPaused = false
      // A fresh game never carries a tie-break (resetGame already cleared
      // it on the rematch path; this covers direct startGame calls).
      this.tieBreak = null
      // A bare startGame() (rematch from the game-over modal) must not
      // resurrect the modal over the new game.
      this.isGameOver = false
      this.requestWakeLock()
      analytics.gameStart(this.mode, this.players.length, this.questions.length)
      this.trackQuestionShown()
      this.saveGame()
    },
    // Fires question_shown for the current round's question (question IDs
    // per the analytics telemetry list). No-op when the round has no
    // question. Called on game start and every round advance.
    trackQuestionShown() {
      const question = this.questions[this.round]
      if (question) analytics.questionShown(question.id, question.category)
    },
    clearSeenQuestions() {
      resetSeenQuestions()
    },
  },
})
