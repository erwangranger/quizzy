<template>
  <div :inert="overlayUp">
    <p v-if="store.poolReset" class="pool-reset">{{ t('questions.poolReset') }}</p>
    <p class="category-label">
      {{ categoryLabel(currentQuestion.category) }}
      <span class="difficulty" :data-level="currentQuestion.difficulty">{{
        t(`difficulty.${currentQuestion.difficulty}`)
      }}</span>
    </p>
    <!-- WCAG 3.1.2 Language of Parts: a drawn question carries its own lang
         ('en'/'fr', normalized at custom-bank load), which can differ from the
         page language (persisted locale restored over a bank preset after a
         manual switch, or a mixed-language bank). Binding it on the bank-item
         text lets the screen reader switch pronunciation for that part only;
         the surrounding UI chrome already matches the page language by
         construction, so it stays unmarked. -->
    <h2 :lang="currentQuestion.lang">{{ currentQuestion.question }}</h2>
    <ul v-if="choicesVisible" :class="{ revealed: store.revealed }">
      <li v-for="(choice, i) in choices" :key="i">
        <button :disabled="store.isPaused" :class="choice.classes" @click="answer(choice)">
          <span class="letter">{{ choice.letter }}</span>
          <span class="choice-text" :lang="currentQuestion.lang">{{ choice.text }}</span>
          <!-- Verdict marks + player names at the reveal (scheme 3):
               drawn ✓ on the correct answer, ✗ on picked wrong answers,
               each participant's name stacked on the pill they chose -->
          <template v-if="store.revealed">
            <span v-if="choice.answer" class="vmark ok">
              <svg viewBox="0 0 24 24">
                <circle cx="12" cy="12" r="10.5" />
                <path d="M7.5 12.5l3 3 6-6.5" />
              </svg>
            </span>
            <span v-else-if="pickedWrong(choice)" class="vmark bad">
              <svg viewBox="0 0 24 24">
                <circle cx="12" cy="12" r="10.5" />
                <path d="M8 8l8 8" />
                <path d="M16 8l-8 8" />
              </svg>
            </span>
            <span class="stack">
              <span v-for="(player, j) in pickers(choice)" :key="j" class="ptag" :class="choice.answer ? 'ok' : null">{{
                player.name
              }}</span>
            </span>
          </template>
        </button>
      </li>
    </ul>
    <!-- Everything that is not an answer lives in a footer strip below a
         hairline, so no action resembles the answer buttons above -->
    <div class="foot">
      <div v-if="store.revealed" class="reveal">
        <!-- F3: the reveal announces itself. This wrapper is ONE polite live
             region carrying the result plus the per-player score (a visually
             hidden mirror of the tally below, same store expressions, kept
             in lockstep by a test), so a screen reader hears "Correct
             answer: X" and the score together, exactly once per reveal. The
             flag tray's own status messages stay separate regions: they sit
             outside this wrapper, so a flag action can never re-announce or
             nest inside the reveal region. aria-atomic="false" keeps mark
             toggles from re-reading everything: a change reads only the
             changed line. -->
        <div class="reveal-result" role="status" aria-atomic="false">
          <p class="reveal-answer">
            <strong :lang="currentQuestion.lang">{{
              t('reveal.correctAnswer', { answer: currentQuestion.correct_answer })
            }}</strong>
          </p>
          <p class="reveal-explanation-label">{{ t('reveal.explanation') }}</p>
          <p class="reveal-explanation" :lang="currentQuestion.lang">{{ currentQuestion.explanation }}</p>
          <span v-if="currentQuestion.as_of" class="as-of-badge">{{
            t('reveal.asOf', { date: formatDate(currentQuestion.as_of) })
          }}</span>
          <a
            v-if="currentQuestion.source_url"
            :href="currentQuestion.source_url"
            target="_blank"
            rel="noopener noreferrer"
            class="source-link"
            >{{ t('reveal.source') }}</a
          >
          <!-- Custom decks may link anywhere: name the link's host beside it (t_fcf9a351) -->
          <span v-if="sourceHost" class="source-host">{{ sourceHost }}</span>
          <p v-for="(player, i) in store.players" :key="i" class="sr-only">
            <strong>{{ player.name }}</strong>:
            {{ t('gameover.points', { points: player.score.total + store.pendingPoints(i) }) }}
          </p>
        </div>
        <!-- Flag this question: reason chips open a prefilled GitHub issue;
             the tap that opens the tray also copies the report to the
             clipboard as a fallback for players without a GitHub account -->
        <div class="flag">
          <button v-if="!flagOpen" class="flag-btn" @click="openFlag">{{ t('questions.flag') }}</button>
          <template v-else>
            <p class="flag-lead">{{ t('flag.lead') }}</p>
            <div class="flag-chips">
              <button v-for="r in flagReasons" :key="r.key" class="flag-chip" @click="flagWith(r.key)">
                {{ r.label }}
              </button>
            </div>
            <p v-if="flagCopied" class="flag-copied" role="status">{{ t('flag.copied') }} 🚩</p>
          </template>
          <!-- After a reason is picked: the tray closes, so say what happened.
               window.open with noopener always returns null, so a blocked
               tab cannot be detected; the clipboard copy is the fallback. -->
          <p v-if="flagSent" class="flag-sent" role="status">
            {{ flagCopied ? t('flag.openedCopied') : t('flag.opened') }}
          </p>
        </div>
        <!-- Quizmaster marks who was right -->
        <div v-if="store.mode === 'quizmaster'" class="marks">
          <p class="marks-label">{{ t('reveal.whoWasRight') }}</p>
          <button
            v-for="(player, i) in store.players"
            :key="i"
            :class="store.marks[i] ? 'mark-active' : null"
            :aria-pressed="store.marks[i]"
            @click="store.toggleMark(i)"
          >
            {{ player.name }}
          </button>
        </div>
      </div>
      <!-- Persistent per-player tally: each player's running score, visible
           while advancing between questions (solo shows one entry) -->
      <div class="tally">
        <p v-for="(player, i) in store.players" :key="i">
          <strong>{{ player.name }}</strong>:
          {{ t('gameover.points', { points: player.score.total + store.pendingPoints(i) }) }}
        </p>
      </div>
      <div class="foot-actions">
        <!-- Skip: no one answers or scores this round (e.g. a seen question) -->
        <button v-if="!store.revealed" class="text-btn" @click="skip">{{ t('questions.skip') }}</button>
        <!-- Leave the game and return to the Starter screen -->
        <button class="text-btn" @click="toMenu">{{ t('questions.menu') }}</button>
        <!-- Quizmaster reveals the answer, then marks players -->
        <button v-if="store.mode === 'quizmaster' && !store.revealed" class="primary" @click="store.revealAnswer()">
          {{ t('questions.reveal') }}
        </button>
        <!-- Next: scores and advances (quizmaster after marking, pass-and-play
             and solo after the reveal). Receives keyboard focus at the reveal:
             the disabled answer buttons just dropped focus to the page
             wrapper, and this hand-off saves keyboard users the re-Tab
             (see the revealed watch in the script). -->
        <button v-if="showNext" ref="nextButton" class="primary" @click="advance">
          {{ t('questions.next') }}
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { t, categoryLabel, activeLocale } from '../locales'
import { useGameStore, type Choice } from '../store/store'
import { hostOf } from '../customBank'
import { buildQuestionReport, clipboardText } from '../questionReport'

const store = useGameStore()

const currentQuestion = computed(() => store.questions[store.round])
// Host of the Source link on a custom-deck question; null for built-in
// questions, which keep their existing Source link unchanged.
const sourceHost = computed(() => {
  const q = currentQuestion.value
  return q && q.category === 'custom' && q.source_url ? hostOf(q.source_url) : null
})
const choices = computed(() => currentQuestion.value?.choices ?? [])

// Quizmaster open-answer play hides the choices until the reveal; otherwise
// choices stay on screen for everyone who answers.
const choicesVisible = computed(() => {
  if (store.isPassAndPlay()) return true
  return !store.hiddenChoices
})

// Pass-and-play records the tap privately and hands the phone over; the
// quizmaster taps Reveal instead, so taps are ignored there.
function answer(choice: Choice) {
  if (store.mode === 'quizmaster') return
  store.answer(choice)
}

// Recent-news as_of dates ship as ISO strings; the reveal badge renders them
// in the active locale (e.g. "October 1, 2026" / "1 octobre 2026"). The
// locale key 'reveal.asOf' wraps the formatted date ("As of {date}" / "Le {date}").
function formatDate(iso: string): string {
  return new Intl.DateTimeFormat(activeLocale.value, { dateStyle: 'long' }).format(new Date(`${iso}T00:00:00`))
}

// Players who picked this choice this round, matched by object reference
// (the store keeps the same Choice objects the template passed to answer()),
// so duplicate choice texts never confuse attribution. Quizmaster mode has
// no pick data; marked players stand in as pickers of the correct answer.
function pickers(choice: Choice) {
  if (store.mode === 'quizmaster') {
    return choice.answer ? store.players.filter((_, i) => store.marks[i]) : []
  }
  return store.players.filter((_, i) => store.playerChoices[i] === choice)
}

// Whether any player picked this wrong choice (drives the ✗ mark)
function pickedWrong(choice: Choice) {
  return pickers(choice).length > 0
}

// Next appears at the reveal in every mode: quizmaster after marking,
// pass-and-play and solo after every player has answered.
const showNext = computed(() => store.revealed)

// F8 focus hand-off: the answer buttons bind :disabled="store.isPaused", so
// at the reveal the clicked button disables and focus drops to the page
// wrapper. Keyboard users had to re-Tab from the top of the page every
// question. Instead, when the reveal opens, focus lands on the Next button:
// answer -> Enter (focus on Next) -> Enter advances. nextTick first because
// the button is v-if'd and only exists in the DOM after this re-render.
// Guard: at the last question next() sets isGameOver and the game-over modal
// mounts separately, focusing its own dialog; revealed stays true there so
// this watch does not fire, but if a store path ever sets revealed while the
// modal is up, the guard keeps the hidden board from stealing focus back out
// of the dialog.
const nextButton = ref<HTMLButtonElement | null>(null)
watch(
  () => store.revealed,
  async (revealed) => {
    if (!revealed || store.isGameOver) return
    await nextTick()
    nextButton.value?.focus()
  },
)

// While an overlay covers the board (pass-and-play handoff interstitial or
// the game-over modal), the board must leave the tab order too: inert keeps
// keyboard and assistive-tech focus away from the hidden Skip / Next / Menu
// buttons, where Enter re-scored the final round (doubled totals, duplicate
// history rows and duplicate question_answered events). Condition mirrors
// GameBoard's showInterstitial; at game over the modal is always up.
const overlayUp = computed(() => {
  if (store.isGameOver) return true
  return store.isPassAndPlay() && !store.solo && !store.revealed && store.isPaused && store.answering > 0
})

// F9 keyboard answer shortcuts: digits 1-5 and letters A-E pick the matching
// answer button (the on-screen A-E labels), as the current player, identical
// to a tap on it. Guarded exactly like the buttons: inert at the reveal,
// while paused, when the choices are hidden (quizmaster open-answer play
// hides them until the reveal) and while an overlay covers the board (the
// game-over modal or the pass-and-play handoff interstitial: the board
// wrapper is inert there and shortcuts must not act on the hidden board).
// Modifier chords, key auto-repeat and events rising from form fields are
// ignored. Listener rides on window because focus may sit on the page body
// (the component root is not focusable); removed with the component so the
// Starter and menu screens never shortcut.
function shortcutIndex(key: string): number {
  if (key.length !== 1) return -1
  const digit = '12345'.indexOf(key)
  if (digit >= 0) return digit
  return 'abcde'.indexOf(key.toLowerCase())
}

function onShortcutKey(event: KeyboardEvent) {
  if (event.repeat) return
  if (event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) return
  const target = event.target
  if (
    target instanceof HTMLElement &&
    target.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]')
  ) {
    return
  }
  if (overlayUp.value || store.isPaused || store.revealed || !choicesVisible.value) return
  const choice = choices.value[shortcutIndex(event.key)]
  if (choice) answer(choice)
}

onMounted(() => window.addEventListener('keydown', onShortcutKey))
onUnmounted(() => window.removeEventListener('keydown', onShortcutKey))

// Flag-this-question: the first tap copies the prefilled report to the
// clipboard (fallback for players without GitHub) and opens the reason tray;
// picking a reason opens the prefilled GitHub issue in a new tab.
const flagOpen = ref(false)
const flagCopied = ref(false)
const flagSent = ref(false)

type FlagReason = 'wrongAnswer' | 'badExplanation' | 'stale' | 'deadSource'

// Reason chips are conditional: a question with no as_of cannot be outdated
// and no source_url cannot have a dead link.
const flagReasons = computed<{ key: FlagReason; label: string }[]>(() => {
  const q = currentQuestion.value
  if (!q) return []
  const keys: FlagReason[] = ['wrongAnswer', 'badExplanation']
  if (q.as_of) keys.push('stale')
  if (q.source_url) keys.push('deadSource')
  return keys.map((key) => ({ key, label: t(`flag.${key}`) }))
})

function openFlag() {
  const report = buildQuestionReport(currentQuestion.value!)
  navigator.clipboard
    .writeText(clipboardText(report))
    .then(() => {
      flagCopied.value = true
    })
    .catch(() => {})
  flagOpen.value = true
}

function flagWith(key: FlagReason) {
  const reason = flagReasons.value.find((r) => r.key === key)?.label
  const report = buildQuestionReport(currentQuestion.value!, reason)
  window.open(report.url, '_blank', 'noopener,noreferrer')
  flagOpen.value = false
  flagSent.value = true
}

function resetFlag() {
  flagOpen.value = false
  flagCopied.value = false
  flagSent.value = false
}

// Score the round and move on
function advance() {
  resetFlag()
  store.pauseGame()
  store.next()
  // Close About menu if open
  if (store.aboutShow) {
    store.aboutToggle()
  }
}
// Skip the round: no one answers or scores
function skip() {
  resetFlag()
  store.skipRound()
  // Close About menu if open
  if (store.aboutShow) {
    store.aboutToggle()
  }
}

// Leave the game and return to the Starter screen
function toMenu() {
  resetFlag()
  store.resetGame()
  store.newGame()
  // Close About menu if open
  if (store.aboutShow) {
    store.aboutToggle()
  }
}
</script>

<style lang="scss" scoped>
@use '../styles/variables' as *;

div {
  background-color: var(--c-panel);
  border-radius: 25px;
  margin-bottom: 2em;
  padding: 1em 1em 0.5em;
  min-width: 320px;
}

// Was an h3 (category labels the question, not a section, so it stays out of
// the heading outline). Keeps the h3 look: UA size 1.17em and bold.
.category-label {
  font-size: 1.17em;
  font-weight: bold;
  margin: 1em 0;
  color: var(--c-label);
}

.difficulty {
  display: inline-block;
  font-size: 0.55em;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  padding: 0.15em 0.7em;
  border-radius: 999px;
  border: 1px solid currentColor;
  vertical-align: middle;
  margin-left: 0.5em;

  &[data-level='1'] {
    color: var(--c-label);
  }

  &[data-level='2'] {
    color: var(--c-label);
  }

  &[data-level='3'] {
    color: var(--c-label);
  }
}

.pool-reset {
  background-color: var(--c-reveal);
  border-radius: 12px;
  color: var(--c-ink);
  font-size: 0.9em;
  margin: 0 0 1em;
  padding: 0.4em 1em;
}

.reveal-answer {
  margin: 0;
}

.reveal-explanation {
  font-size: 0.95em;
  margin: 0.5em 0 0;
}
.reveal-explanation-label {
  font-size: 0.8em;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  margin: 1em 0 0.25em;
  color: var(--c-label);
}

// Flag this question: quiet action below the Source link. The .reveal scoped
// bare-div card rule leaks onto child divs (see .foot/.tally), so .flag and
// .flag-chips carry explicit resets.
.flag {
  margin: 0.5em 0 0;
  padding: 0;
  min-width: 0;
  border-radius: 0;
  background: transparent;
}

.flag-lead {
  font-size: 0.8em;
  margin: 0.5em 0 0.25em;
  color: var(--c-label);
}

.flag {
  margin: 0.25em 0 0;
}

.flag-btn {
  background: transparent;
  border: 0;
  border-radius: 0;
  color: var(--c-ink);
  // Full opacity: the old 0.6 dim put the label below 4.5:1 on --c-reveal
  opacity: 1;
  font-size: 0.7em;
  font-family: 'Quicksand', sans-serif;
  // Tap-target pass (issue #86): measured 85x24; the 44px box-sizing strip
  // brings the height to the iOS HIG minimum without raising the type size
  box-sizing: border-box;
  min-height: 44px;
  padding: 0.2em 0.9em;
  cursor: pointer;
  width: auto;
  max-width: none;
}

.flag-btn:hover {
  opacity: 1;
}

.flag-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5em;
  margin: 0;
  padding: 0;
  min-width: 0;
  border-radius: 0;
  background: transparent;
}

// Small pill options in the vein of the quizmaster marks pills
.flag-chip {
  background-color: var(--c-reveal);
  border: 1px solid var(--c-reveal-strong);
  border-radius: 10px;
  color: var(--c-ink);
  font-size: 0.8em;
  margin: 0;
  min-height: 44px;
  padding: 0.4em 0.9em;
  cursor: pointer;
  width: auto;
}

.flag-chip:hover {
  background-color: var(--c-reveal);
}

.flag-sent,
.flag-copied {
  font-size: 0.75em;
  color: var(--c-label);
  margin: 0.5em 0 0;
}

.as-of-badge {
  display: block;
  font-size: 0.75em;
  color: var(--c-label);
  margin-top: 0.15em;
}

.source-host {
  display: inline-block;
  margin-left: 0.25em;
  font-size: 0.85em;
  opacity: 0.8;
  word-break: break-all;
}

.source-link {
  display: inline-block;
  margin-top: 0.25em;
  // Tap-target pass (issue #86): the bare text link measured 39x15, under
  // the 44px iOS HIG minimum on both axes. The padding widens the strip
  // and line-height centers the label inside it.
  box-sizing: border-box;
  min-height: 44px;
  line-height: 44px;
  padding: 0 0.75em;
  color: var(--c-ink);
  text-decoration: underline;
  font-size: 0.9em;
}

.marks {
  margin-top: 1em;

  .marks-label {
    margin: 0 0 0.5em;
  }

  button {
    margin: 0.25em;
    width: auto;
    min-height: 44px;
    padding: 0.5em 1em;
  }
}
.tally {
  margin: 1em 0 0;
  padding: 0;
  min-width: 0;
  border-radius: 0;
  background: transparent;

  p {
    margin: 0.25em 0;
    font-size: 0.9em;
  }
}

.mark-active {
  background-color: var(--c-correct);
  border: 2px solid var(--c-correct);
  color: var(--c-on-signal);
}

// Verdict marks beside the answers (scheme 3, answer-marks mockup):
// stroke-drawn ringed ✓ on the correct pill, ✗ beside each answer a player
// picked, and player names stacked as tags on the pill they chose.
// Verdict marks slide in over 0.25s (transform, composited); the pills shift
// right in one margin step at the same moment. No padding transition: animating
// padding re-measures the whole list on every frame (janky on iOS).
ul.revealed {
  padding-left: 40px;

  .vmark {
    animation: mark-in 0.25s ease-out forwards;
  }
}

// A–E choice labels: a solid dark disc pinned to the pill's left edge, always
// visible with a white letter (WCAG-checked contrast on the idle white pill
// and on the green/red revealed pills alike). Letters are the same in English
// and French, so no locale strings here; the store's seeded shuffle keeps the
// right answer's letter stable across instances while rotating between
// questions.
.letter {
  position: absolute;
  left: 0.6em;
  top: 50%;
  transform: translateY(-50%);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.9em;
  height: 1.9em;
  border-radius: 50%;
  background-color: var(--c-panel);
  color: var(--c-ink);
  font-size: 0.65em;
  font-weight: bold;
}

// Answer text clears the letter disc
.choice-text {
  display: block;
  margin-left: 3em;
  margin-right: 0.2em;
}

// At the reveal the player-tag stack is absolutely pinned to the pill's
// right edge while the text reserves no room for it: on the demo bank the
// "Player 1" tag ran to within 0-2px of the answer text, and longer answers
// slide straight under it (issue #86). Reserve the tag zone in the text
// flow and cap the stack to the same width, so text and tags keep a
// constant gap for any player-name length; longer names ellipsize instead
// of colliding (full names stay visible in the score tally).
ul.revealed .choice-text {
  margin-right: 5em;
}

@keyframes mark-in {
  from {
    transform: translateY(-50%) translateX(-16px);
  }
  to {
    transform: translateY(-50%) translateX(0);
  }
}

li {
  position: relative;
}

// Marks and letter badges position against the pill, not the full-width li:
// every answer button is the containing block, so the A–E disc sits inside
// the pill box before the reveal too (not only on .correct/.incorrect pills).
button {
  position: relative;
}

.vmark {
  position: absolute;
  left: -34px;
  top: 50%;
  transform: translateY(-50%);
  width: 26px;
  height: 26px;

  svg {
    filter: drop-shadow(0 2px 3px rgba(0, 0, 0, 0.35));

    circle {
      fill: none;
      stroke-width: 2.5;
      stroke-dasharray: 76;
      stroke-dashoffset: 76;
      animation: mark-draw 0.6s ease-out 0.1s forwards;
    }

    path {
      fill: none;
      stroke-width: 3.5;
      stroke-linecap: round;
      stroke-linejoin: round;
      stroke-dasharray: 32;
      stroke-dashoffset: 32;
      animation: mark-draw 0.5s ease-out 0.25s forwards;
    }
  }

  &.ok {
    circle {
      stroke: var(--c-correct);
    }
    path {
      stroke: var(--c-correct);
    }
  }

  &.bad {
    circle {
      stroke: var(--c-incorrect);
    }
    path {
      stroke: var(--c-incorrect);
    }
    path:nth-child(2) {
      animation-delay: 0.45s;
    }
    path:nth-child(3) {
      animation-delay: 0.65s;
    }
  }
}

.stack {
  position: absolute;
  right: 10px;
  top: 50%;
  transform: translateY(-50%);
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 4px;
  // Paired with the ul.revealed .choice-text margin-right above: the tag
  // column can never grow wider than the zone the text reserves
  max-width: 5em;

  .ptag {
    font-size: 0.7em;
    font-weight: bold;
    background: var(--c-incorrect);
    color: var(--c-on-signal);
    border: 2px solid var(--c-ink);
    border-radius: 190px;
    padding: 0.2em 0.7em;
    white-space: nowrap;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    opacity: 0;
    animation: tag-in 0.3s ease-out 1.1s forwards;

    &.ok {
      background: var(--c-correct);
    }

    &:nth-child(2) {
      animation-delay: 1.25s;
    }

    &:nth-child(3) {
      animation-delay: 1.4s;
    }
  }
}

// The correct pill pops as its mark draws in
button.correct {
  animation: pill-pop 0.45s cubic-bezier(0.2, 1.4, 0.4, 1) 0.2s backwards;
}

@keyframes mark-draw {
  to {
    stroke-dashoffset: 0;
  }
}

@keyframes tag-in {
  to {
    opacity: 1;
  }
}

@keyframes pill-pop {
  0% {
    transform: scale(0.6);
  }
  60% {
    transform: scale(1.12);
  }
  100% {
    transform: scale(1);
  }
}

@media (prefers-reduced-motion: reduce) {
  ul.revealed .vmark {
    animation: none;
  }
  .vmark circle,
  .vmark path {
    animation: none;
    stroke-dashoffset: 0;
  }

  .stack .ptag {
    animation: none;
    opacity: 1;
  }

  button.correct {
    animation: none;
  }
}

@media (max-width: 600px) {
  div {
    border-radius: 0;
    margin-bottom: 1em;
    padding: 0.25em 1em 0.5em;
    min-width: auto;
  }

  // Marks hang in a 26px gutter: trim the pill's own padding so the mark
  // stays inside the card instead of clipping past its edge
  ul.revealed {
    padding-left: 30px;
  }

  .vmark {
    left: -28px;
    width: 24px;
    height: 24px;
  }
}

.correct {
  background-color: var(--c-correct);
  border: 2px solid var(--c-correct);
  color: var(--c-on-signal);
}

.incorrect {
  background-color: var(--c-incorrect);
  border: 2px solid var(--c-incorrect);
  color: var(--c-on-signal);
}
// Footer strip: everything that is not an answer sits below a hairline,
// separated from the answer buttons' visual zone
.foot {
  border-top: 1px solid rgba(255, 255, 255, 0.25);
  border-radius: 0;
  margin: 1.2em 0 0;
  min-width: 0;
  padding: 0.8em 1em 0;
}

.reveal {
  background-color: var(--c-reveal);
  border-radius: 12px;
  color: var(--c-ink);
  margin: 0.8em 0;
  padding: 1em;
  text-align: left;
}

// F3 status wrapper: the scoped bare-div card rule above leaks onto every
// child div (the reason .flag/.tally carry explicit resets); the live region
// must stay invisible on the reveal panel and let the result block's own
// elements lay out exactly as before the wrapper existed.
.reveal-result {
  margin: 0;
  padding: 0;
  min-width: 0;
  border-radius: 0;
  background: transparent;
}

// Visually hidden, exposed to assistive tech: the score half of the reveal
// announcement (see .reveal-result). Clipped to nothing so it cannot shift
// the panel layout; the visible tally stays the sighted players' copy.
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
  border: 0;
}

.foot-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin: 0;
  min-width: 0;
  padding: 0 0 0.6em;
}

// Quiet text actions: skip the round, leave for the Starter screen
.text-btn {
  background: transparent;
  border: 0;
  border-radius: 0;
  color: var(--c-ink);
  // Full opacity: the old 0.75 dim put the label below 4.5:1 on --c-panel
  opacity: 1;
  font-size: 0.85em;
  font-family: 'Quicksand', sans-serif;
  // Tap-target pass (issue #86): height was already 44 but Skip measured
  // only 36 wide; min-width plus a wider strip clears the 44px minimum
  box-sizing: border-box;
  min-height: 44px;
  min-width: 44px;
  padding: 0.4em 1em;
  cursor: pointer;
  width: auto;
  max-width: none;
}

.text-btn:hover {
  opacity: 1;
}

// Compact primary action: reveal the answer, next question
.primary {
  background-color: var(--c-correct);
  border: 2px solid var(--c-correct);
  border-radius: 10px;
  color: var(--c-on-signal);
  font-size: 0.95em;
  font-weight: bold;
  margin: 0 0 0 auto;
  // Tap-target pass (issue #86): Next measured 69x33; the 44px strip lifts
  // the height to the iOS HIG minimum (button content centers itself)
  box-sizing: border-box;
  min-height: 44px;
  padding: 0.5em 1.4em;
  width: auto;
}

@media (hover: hover) {
  .primary:hover,
  .primary:active {
    background-color: var(--c-correct);
    border-color: var(--c-correct);
    color: var(--c-on-signal);
  }
}
</style>
