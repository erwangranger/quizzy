<template>
  <div ref="dialog" class="modal fade-in" role="dialog" aria-modal="true" tabindex="-1" @keydown="onKeydown">
    <div class="container slide-in">
      <!-- Single player scores -->
      <div v-if="store.solo">
        <h1>{{ t('gameover.title') }}</h1>
        <p class="player-name">{{ store.players[0]?.name }}</p>
        <h2 v-if="store.setup.weightByDifficulty">
          {{ t('gameover.points', { points: store.players[0]?.score.total ?? 0 }) }}
        </h2>
        <h2 v-else>
          {{ t('gameover.score', { score: store.players[0]?.score.total ?? 0, total: store.answeredTotal }) }}
        </h2>
        <p>{{ scoreMessage }}</p>
        <h3>{{ t('gameover.breakdown') }}</h3>
        <ul class="breakdown">
          <li v-for="(line, i) in soloBreakdown" :key="i">{{ line }}</li>
        </ul>
      </div>
      <!-- Multiplayer ranking -->
      <div v-else>
        <h1>{{ t('gameover.title') }}</h1>
        <h3>{{ t('gameover.breakdown') }}</h3>
        <ol class="ranking">
          <li v-for="(entry, i) in store.ranking" :key="i">
            <h2>
              {{ rankLabel(entry.rank) }}
              {{ entry.player.name }}
              <span :class="entry.rank === 1 ? 'score-high' : ''">
                {{ t('gameover.points', { points: entry.player.score.total }) }}
              </span>
              — {{ t('gameover.correct', { correct: correctCount(entry.player), total: store.answeredTotal }) }}
            </h2>
            <ul class="breakdown" v-if="breakdownText(entry.player).length > 0">
              <li v-for="(line, i) in breakdownText(entry.player)" :key="i">{{ line }}</li>
            </ul>
          </li>
        </ol>
        <!-- Quizmaster tie-break (host pack): several teams share rank 1
             and a hosted night needs a winner. One extra question, drawn
             outside the played pool, is shown here for the host to read
             aloud; Reveal shows the answer and the host calls the winner.
             Scores and ranks stay untouched: the tie stands on the board
             until the host announces the result. -->
        <div v-if="store.tieBreak" class="tiebreak">
          <h3>{{ t('gameover.tiebreak.title') }}</h3>
          <p class="tiebreak-lead">{{ tiebreakLead }}</p>
          <p class="tiebreak-question">{{ store.tieBreak.question }}</p>
          <button v-if="!revealed" @click="revealed = true">{{ t('questions.reveal') }}</button>
          <p v-else class="tiebreak-answer">
            {{ t('reveal.correctAnswer', { answer: store.tieBreak.correct_answer }) }}
          </p>
          <p class="tiebreak-call">{{ t('gameover.tiebreak.call') }}</p>
        </div>
      </div>
      <!-- Night totals: cumulative standings across the night's games, kept
           across rematches until the host ends the night (or the session
           goes stale). The crowning view replaces the live standings after
           End Night; the frozen standings stay visible for the verdict.
           Solo renders none of this (nights are a multiplayer thing): the
           whole block is guarded on !store.solo, End Night button included. -->
      <template v-if="!store.solo">
        <div v-if="store.nightEnded" class="night">
          <h3 class="night-champion">🏆 {{ t('gameover.night.champion', { names: championNames.join(' & ') }) }}</h3>
          <ul class="ranking night-standings">
            <li v-for="(row, i) in endedRows" :key="i">
              {{ row.rank }}.
              {{ row.name }}
              <span :class="row.rank === 1 ? 'score-high' : ''">
                {{ t('gameover.points', { points: row.total }) }}
              </span>
            </li>
          </ul>
        </div>
        <div v-else-if="store.night" class="night">
          <h3>{{ t('gameover.night.standings') }}</h3>
          <p class="night-after">{{ afterLabel }}</p>
          <ul class="ranking night-standings">
            <li v-for="(row, i) in nightRows" :key="i">
              {{ row.rank }}.
              {{ row.name }}
              <span :class="row.rank === 1 ? 'score-high' : ''">
                {{ t('gameover.points', { points: row.total }) }}
              </span>
            </li>
          </ul>
          <button @click="endNight">{{ t('gameover.night.end') }}</button>
        </div>
      </template>
      <!-- Share card (t_569c267f): explicit-tap-only. Nothing shares and
           nothing touches the clipboard until the Share button is tapped;
           the card previews exactly the text the share carries, composed
           from the result payload above (score, ranking, category grid,
           message, URL). Tie handling follows the spec: plain repeated
           ranks, a pending line while a tie-break question is drawn, never
           a declared winner. -->
      <section class="share-card" aria-labelledby="share-card-title">
        <h3 id="share-card-title">{{ t('share.title') }}</h3>
        <div class="share-summary">
          <template v-if="store.solo">
            <p class="share-score">{{ shareScoreLine }}</p>
            <ul v-if="shareGrid.length > 0" class="share-grid">
              <li v-for="cell in shareGrid" :key="cell.category">
                <span class="emoji" aria-hidden="true">{{ CATEGORY_EMOJI[cell.category] }}</span>
                <strong class="count">{{ cell.count }}</strong>
                <span class="cat">{{ categoryLabel(cell.category) }}</span>
              </li>
            </ul>
            <p class="share-message">{{ scoreMessage }}</p>
          </template>
          <template v-else>
            <p v-for="(row, i) in shareStandings" :key="i" class="share-standing">
              <strong>{{ row.rank }}.</strong>
              {{ row.name }}
              ·
              <span :class="row.rank === 1 ? 'pts-high' : ''">{{ t('gameover.points', { points: row.points }) }}</span>
              · {{ t('gameover.correct', { correct: row.correct, total: store.answeredTotal }) }}
            </p>
            <p v-if="shareTie" class="share-standing share-tie">{{ shareTieLine }}</p>
          </template>
          <p class="share-url">{{ t('share.cta', { url: shareUrl }) }}</p>
        </div>
        <button
          type="button"
          class="share-btn"
          :class="{ 'is-copied': shareCopied }"
          aria-live="polite"
          @click="onShare"
        >
          <span class="icon" aria-hidden="true">
            <svg
              class="glyph-share"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <circle cx="18" cy="5" r="3" />
              <circle cx="6" cy="12" r="3" />
              <circle cx="18" cy="19" r="3" />
              <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
              <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
            </svg>
            <svg
              class="glyph-check"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2.5"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <polyline points="20 6 9 17 4 12" />
            </svg>
          </span>
          <span class="label">{{ shareCopied ? t('share.copied') : t('share.button') }}</span>
        </button>
        <!-- Terminal fallback (clipboard refused or unavailable): the
             composed text becomes selectable so the player can copy it by
             hand. No silent catch: the hint says what happened. -->
        <template v-if="shareFallbackText !== null">
          <p class="share-fallback-hint" role="status">{{ t('share.fallbackHint') }}</p>
          <p class="share-fallback" tabindex="0">{{ shareFallbackText }}</p>
        </template>
      </section>
      <!-- Restart game buttons -->
      <button @click="newGame(true)">{{ t('gameover.newGame') }}</button>
      <button v-if="!store.solo" @click="newGame(false)">{{ t('gameover.rematch') }}</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useGameStore, type Player } from '../store/store'
import { t, categoryLabel } from '../locales'
import { nightChampions, nightTotals } from '../night'
import { analytics } from '../analytics'
import { appShareUrl, buildShareText, CATEGORY_EMOJI, type ShareCategoryCount } from '../share'
import type { Category } from '../questions/schema'

const store = useGameStore()

// Focus lands in the modal when it opens: keyboard and assistive-tech users
// start inside the dialog instead of on the (inert) board behind it. The
// keydown handler below keeps them in: Tab and Shift+Tab are trapped inside
// the dialog (they wrap at its focusable ends) and Escape dismisses the
// finished game back to the Starter, like the board's Main Menu button.
const dialog = ref<HTMLElement | null>(null)
onMounted(() => {
  dialog.value?.focus()
})

// Focusable elements inside the dialog, DOM order. The New Game and Rematch
// buttons are the only ones today; the selector stays generic so a future
// link or field added to the modal is trapped too. Disabled buttons are
// skipped; there are no hidden focusables (the v-if'd buttons unmount).
const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

function focusableElements(): HTMLElement[] {
  const root = dialog.value
  if (!root) return []
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR))
}

// Keydown lives on the dialog root: focus starts here on mount and the trap
// keeps it inside, so every keystroke in the modal bubbles up to it.
function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    toMenu()
    return
  }
  if (event.key !== 'Tab') return
  const focusables = focusableElements()
  const first = focusables[0]
  const last = focusables[focusables.length - 1]
  if (!first || !last) {
    // Nothing to cycle (modal without focusables): park focus on the dialog.
    event.preventDefault()
    return
  }
  const root = dialog.value
  const active = document.activeElement
  const inside = root !== null && active !== null && root.contains(active)
  if (event.shiftKey) {
    // Wrap when leaving through the top: Shift+Tab on the first focusable
    // moves to the last. Focus on the dialog itself or escaped outside is
    // pulled back onto the last focusable too.
    if (active === first || active === root || !inside) {
      event.preventDefault()
      last.focus()
    }
  } else if (active === last || active === root || !inside) {
    // Wrap when leaving through the bottom: Tab on the last focusable moves
    // to the first. Tab on the dialog itself goes to the first focusable.
    event.preventDefault()
    first.focus()
  }
}

// Escape dismisses the finished game back to the Starter, the same store
// transition as the board's Main Menu button (Questions.vue toMenu, minus
// that component's flag tray): resetGame + newGame, and close the About menu
// if open. It is a dismiss, never New Game / Rematch (those draw a fresh
// game with startGame). The isGameOver guard makes the transition
// idempotent: a key repeat or a second Escape before the v-if'd modal
// unmounts cannot re-run it, and this path fires no game-over handling of
// its own (resetGame/newGame only ever clear isGameOver, never set it).
// The night session is deliberately kept on Escape: a dismiss must not
// destroy the running standings. New Game is the explicit fresh-night
// action; End Night crowns the leader.
function toMenu() {
  if (!store.isGameOver) return
  store.resetGame()
  store.newGame()
  // Close About menu if open (same as the Main Menu button's handler)
  if (store.aboutShow) {
    store.aboutToggle()
  }
}

// Award message for solo mode, by correct-answer ratio (not weighted points)
const scoreMessage = computed(() => {
  const total = Math.max(store.answeredTotal, 1)
  const player = store.players[0]
  const correct = player ? correctCount(player) : 0
  const ratio = correct / total
  if (correct === 0) return t('message.0')
  if (ratio >= 1) return t('message.10')
  if (ratio >= 0.8) return t('message.8')
  if (ratio >= 0.6) return t('message.6')
  if (ratio >= 0.4) return t('message.4')
  if (ratio >= 0.2) return t('message.2')
  return t('message.1')
})

// Solo: one line per category answered correctly.
const soloBreakdown = computed(() => {
  const counts = store.categoryBreakdown[0]
  if (!counts) return []
  return (Object.keys(counts) as Category[]).map((category) => `${categoryLabel(category)}: ${counts[category]}`)
})

// Correct history entries per player (weighting can make total != count)
function correctCount(player: Player): number {
  return player.score.history.filter((h) => h.correct).length
}

// Ties share a rank: "1." for winners, "2." etc. afterwards.
function rankLabel(rank: number): string {
  return `${rank}.`
}

// Tie-break (host pack): the modal only renders the section when the store
// drew one, so the tied names and the shared total come straight from the
// ranking. Up to 8 teams can share rank 1; the list stays a simple join.
const revealed = ref(false)
const tiebreakLead = computed(() => {
  const tied = store.ranking.filter((entry) => entry.rank === 1)
  const names = tied.map((entry) => entry.player.name).join(', ')
  const points = tied[0]?.player.score.total ?? 0
  return t('gameover.tiebreak.lead', { names, points })
})

// One readable line per category the player answered correctly.
function breakdownText(player: Player): string[] {
  const index = store.players.indexOf(player)
  const counts = store.categoryBreakdown[index]
  if (!counts) return []
  return (Object.keys(counts) as Category[]).map((category) => `${categoryLabel(category)}: ${counts[category]}`)
}

// Night standings rows, ranked by night total (ties share a rank). The live
// session renders the running table; the frozen one renders under the crown.
const nightRows = computed(() => (store.night ? nightTotals(store.night) : []))
const endedRows = computed(() => (store.nightEnded ? nightTotals(store.nightEnded) : []))
const championNames = computed(() => (store.nightEnded ? nightChampions(store.nightEnded) : []))

// t() has no plural support (same constraint as starter.customLoaded), so the
// 1-game wording gets its own key.
const afterLabel = computed(() => {
  const games = store.night?.games ?? 0
  return games === 1 ? t('gameover.night.afterOne') : t('gameover.night.after', { games })
})

function endNight() {
  store.endNight()
}

// ---- Share card (t_569c267f) ----

const shareUrl = computed(() => appShareUrl())

// The score line in the same format the modal shows it: "Score: x/y"
// unweighted, "{points} pts" when Weight by Difficulty is on.
const shareScoreLine = computed(() => {
  const points = store.players[0]?.score.total ?? 0
  return store.setup.weightByDifficulty
    ? t('gameover.points', { points })
    : t('gameover.score', { score: points, total: store.answeredTotal })
})

// Solo emoji grid: same counts the breakdown list shows, as one cell per
// category with the fixed code emoji.
const shareGrid = computed<ShareCategoryCount[]>(() => {
  const counts = store.categoryBreakdown[0]
  if (!counts) return []
  return (Object.keys(counts) as Category[]).map((category) => ({
    category,
    count: counts[category] ?? 0,
  }))
})

interface ShareStandingRow {
  rank: number
  name: string
  points: number
  correct: number
}

// Multiplayer standings rows: the same data the ranking renders, with the
// competition rank (repeated on ties) instead of ordinals.
const shareStandings = computed<ShareStandingRow[]>(() =>
  store.ranking.map((entry) => ({
    rank: entry.rank,
    name: entry.player.name,
    points: entry.player.score.total,
    correct: correctCount(entry.player),
  })),
)

// A tie is any rank repeated in the standings.
const shareTie = computed(() => new Set(store.ranking.map((entry) => entry.rank)).size < store.ranking.length)

// Tie phrasing follows the spec: while a tie-break question is drawn the
// share shows the pending line; otherwise (permanent tie, e.g. pass-and-play
// at 0-0) a plain tied-game line. It never declares a winner.
const shareTieLine = computed(() => (store.tieBreak ? t('share.tiePending') : t('share.tieTied')))

// The exact text the share carries (also the terminal-fallback block's
// content): what the player previews is what gets sent.
const shareText = computed(() =>
  buildShareText({
    solo: store.solo,
    scoreLine: shareScoreLine.value,
    message: scoreMessage.value,
    grid: shareGrid.value,
    standings: shareStandings.value,
    total: store.answeredTotal,
    tie: shareTie.value,
    tieBreakPending: store.tieBreak !== null,
  }),
)

const shareCopied = ref(false)
const shareFallbackText = ref<string | null>(null)
const shareBusy = ref(false)
let shareCopiedTimer: ReturnType<typeof setTimeout> | undefined

onUnmounted(() => clearTimeout(shareCopiedTimer))

// Clipboard write with every failure class covered (red-team R7): the
// clipboard API can be missing entirely (insecure context, old webview),
// which makes a bare .writeText() call throw synchronously, and writeText()
// can reject. Both funnel to false so the selectable-text block takes over.
async function copyShareText(text: string): Promise<boolean> {
  try {
    if (typeof navigator.clipboard?.writeText !== 'function') return false
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}

function showShareCopied() {
  shareCopied.value = true
  clearTimeout(shareCopiedTimer)
  shareCopiedTimer = setTimeout(() => {
    shareCopied.value = false
  }, 2500)
}

// One tap = one attempt = one share_tapped event, fired when the attempt
// settles so the outcome is real. The single-flight guard folds double-taps
// (and taps during the Copied confirmation) into one attempt, so one
// gesture can never fire the event twice.
async function onShare() {
  if (shareBusy.value || shareCopied.value) return
  shareBusy.value = true
  const text = shareText.value
  const variant = store.solo ? 'solo' : 'multiplayer'
  let method: 'share_sheet' | 'clipboard' | 'text_fallback'
  let outcome: 'completed' | 'cancelled' | 'fallback'
  if (typeof navigator.share === 'function') {
    method = 'share_sheet'
    try {
      await navigator.share({ title: t('app.title'), text })
      outcome = 'completed'
    } catch (error) {
      if ((error as DOMException | undefined)?.name === 'AbortError') {
        // Player backed out of the sheet: still a tap, not an error.
        outcome = 'cancelled'
      } else {
        // Non-cancel share failure (permission, unsupported data): route
        // to the clipboard instead of dying, the sheet is not the only
        // channel.
        method = 'clipboard'
        if (await copyShareText(text)) {
          outcome = 'completed'
          showShareCopied()
        } else {
          method = 'text_fallback'
          outcome = 'fallback'
          shareFallbackText.value = text
        }
      }
    }
  } else {
    method = 'clipboard'
    if (await copyShareText(text)) {
      outcome = 'completed'
      showShareCopied()
    } else {
      method = 'text_fallback'
      outcome = 'fallback'
      shareFallbackText.value = text
    }
  }
  analytics.shareTapped(variant, method, outcome)
  shareBusy.value = false
}

function newGame(payload: boolean) {
  if (payload) {
    // New Game starts a new night (proposal: rematch continues the night,
    // a new game starts one): drop the running session without crowning.
    // Rematch keeps it; the next game-over folds into the stored night.
    store.discardNight()
  }
  store.resetGame()
  if (payload) {
    store.newGame()
  } else {
    store.startGame()
  }
}
</script>

<style lang="scss" scoped>
@use '../styles/variables' as *;

button {
  background-color: var(--c-btn-accent);
  border: 2px solid var(--c-btn-accent);
  color: var(--c-on-accent);
  width: 90%;
  &:first-child {
    margin-top: 2em;
  }
}

h1,
p {
  color: var(--c-on-surface);
}

.player-name {
  color: var(--c-accent-strong);
  font-size: 1.2em;
  font-weight: bold;
  margin: 0;
}

h2 {
  color: var(--c-accent-strong);
}

h3 {
  color: var(--c-on-surface);
  margin-top: 1em;
}

.ranking {
  list-style: none;
  margin: 0;
  padding: 0;
  text-align: left;
}

.breakdown {
  list-style: none;
  margin: 0;
  padding: 0 0 0 1.5em;
  font-size: 0.9em;

  li {
    color: var(--c-on-surface);
  }
}

.night {
  margin-top: 1.5em;
}

.night-after {
  color: var(--c-on-surface);
  margin: 0.25em 0 0;
}

.night-standings {
  margin-top: 0.5em;
}

.night-champion {
  color: var(--c-accent-strong);
  margin-bottom: 0.25em;
}

// Tie-break block: visually set off from the ranking so the host's eye
// lands on it at the table. Text rides --c-on-surface over the container
// surface, the same ink the rest of the modal uses.
.tiebreak {
  border: 2px solid var(--c-btn-accent);
  border-radius: 12px;
  margin-top: 1.5em;
  padding: 1em 1.25em;

  h3 {
    margin-top: 0;
  }

  .tiebreak-lead {
    color: var(--c-on-surface);
  }

  .tiebreak-question {
    color: var(--c-on-surface);
    font-weight: bold;
  }

  .tiebreak-answer {
    color: var(--c-on-surface);
    font-weight: bold;
  }

  .tiebreak-call {
    color: var(--c-on-surface);
    font-size: 0.9em;
  }
}

.container {
  background-color: var(--c-surface);
  border-radius: 25px;
  color: var(--c-on-surface);
  margin-top: 4em;
  max-height: 80vh;
  overflow-y: auto;
  padding: 2em 2.5%;
}

.modal {
  align-items: center;
  animation: fade-in 0.75s ease forwards; // defined in main.scss
  background-color: rgba(0, 0, 0, 0.5);
  display: flex;
  flex-direction: column;
  position: fixed;
  inset: 0;
  width: 100%;
  z-index: 9999;
}

.slide-in {
  animation: slide-in 0.75s ease forwards;
}

@keyframes slide-in {
  0% {
    opacity: 0;
    transform: translateY(-400px);
  }
  25% {
    transform: translateY(100px);
  }
  75% {
    opacity: 1;
  }
  100% {
    transform: translateY(0);
  }
}

// Share card (t_569c267f), styles lifted from the approved design mock's
// share-card.css: token-only theming, one section after the result block,
// before the New Game / Rematch buttons.
.share-card {
  border-top: 1px solid var(--c-shade);
  margin-top: 2em;
  padding-top: 1.5em;
  text-align: center;
}

.share-card h3 {
  color: var(--c-accent-strong);
  margin: 0;
}

.share-summary {
  color: var(--c-on-surface);
  font-size: 0.95em;
}

.share-score {
  color: var(--c-accent-strong);
  font-size: 1.5em;
  font-weight: bold;
  margin: 0.5em 0;
}

.share-grid {
  display: grid;
  gap: 0.5em;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  list-style: none;
  margin: 0.5em 0;
  padding: 0;
}

.share-grid li {
  align-items: center;
  background: var(--c-shade);
  border-radius: 12px;
  display: flex;
  flex-direction: column;
  font-size: 0.9em;
  gap: 0.15em;
  justify-content: center;
  min-width: 0;
  overflow-wrap: anywhere;
  padding: 0.6em 0.4em;
}

.share-grid .emoji {
  font-size: 1.4em;
  line-height: 1;
}

.share-grid .count {
  color: var(--c-on-surface);
}

.share-grid .cat {
  color: var(--c-on-surface);
  opacity: 0.85;
}

.share-message {
  margin: 0.5em 0 0;
}

.share-standing {
  margin: 0.35em 0;
}

.share-standing .pts-high {
  color: var(--c-accent-strong);
  font-weight: bold;
}

.share-tie {
  color: var(--c-on-surface);
  font-style: italic;
}

.share-url {
  color: var(--c-accent-strong);
  font-weight: bold;
  margin: 0.75em 0 0;
  overflow-wrap: anywhere;
}

.share-btn {
  align-items: center;
  border-radius: 190px;
  display: inline-flex;
  font-size: 1.1em;
  gap: 0.5em;
  justify-content: center;
  margin: 0.75em 0 0;
  padding: 1em;
  width: 100%;
}

.share-btn .icon {
  display: inline-flex;
  height: 1.2em;
  width: 1.2em;
}

.share-btn svg {
  height: 100%;
  width: 100%;
}

// Copied confirmation: signal colors swap in, the share glyph becomes a
// check, and the label flips for ~2.5s (revert timer in the component).
.share-btn.is-copied {
  background-color: var(--c-correct);
  border-color: var(--c-correct);
  color: var(--c-on-signal);
}

.share-btn.is-copied .glyph-share {
  display: none;
}

.share-btn .glyph-check {
  display: none;
}

.share-btn.is-copied .glyph-check {
  display: block;
}

// Terminal fallback after a refused/unavailable clipboard copy: the full
// share text becomes selectable so the player can copy it by hand.
.share-fallback-hint {
  color: var(--c-on-surface);
  font-size: 0.9em;
  margin: 0.75em 0 0;
}

.share-fallback {
  background: var(--c-shade);
  border-radius: 8px;
  color: var(--c-on-surface);
  font-size: 0.9em;
  margin: 0.5em 0 0;
  overflow-wrap: anywhere;
  padding: 0.75em 1em;
  text-align: left;
  user-select: text;
  white-space: pre-line;
}

@media (hover: hover) {
  button:hover {
    background-color: var(--c-surface);
    border: 2px solid var(--c-btn-accent);
    color: var(--c-accent-strong);
  }
}

@media (max-width: 600px) {
  .container {
    width: 85%;
  }
}

@media (min-width: 600px) {
  .container {
    width: 500px;
  }
}
</style>
