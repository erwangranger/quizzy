<template>
  <section class="flex-center-col">
    <!-- Interrupted game: primary action above the setup choices -->
    <button v-if="saved" class="start resume" @click="resumeGame">
      {{ t('starter.resume') }}
      <small>{{ t('starter.resumeHint', { round: saved.round + 1, total: saved.questions.length }) }}</small>
    </button>

    <!-- Language selector (segmented) -->
    <div class="seg-row">
      <span class="seg-label">{{ t('starter.language') }}</span>
      <div class="seg" role="group" :aria-label="t('starter.language')">
        <button
          v-for="lang in languages"
          :key="lang"
          type="button"
          :class="store.setup.lang === lang ? 'on' : null"
          :aria-pressed="store.setup.lang === lang"
          @click="chooseLang(lang)"
        >
          {{ t(`starter.lang.${lang}`) }}
        </button>
      </div>
    </div>

    <!-- Player count (1-8, segmented): one player is solo, 2+ reveals the mode choice -->
    <div class="seg-row">
      <span class="seg-label">{{ t('starter.players') }}</span>
      <div class="seg seg-players" role="group" :aria-label="t('starter.players')">
        <button
          v-for="n in maxPlayers"
          :key="n"
          type="button"
          :class="store.setup.players === n ? 'on' : null"
          :aria-pressed="store.setup.players === n"
          @click="store.setSetup({ players: n })"
        >
          {{ n }}
        </button>
      </div>
    </div>

    <!-- Player name editing (one input per player) -->
    <div class="names">
      <label v-for="(player, i) in store.players" :key="i">
        <input
          type="text"
          :value="player.name"
          :aria-label="t('starter.playerName', { n: i + 1 })"
          @input="store.renamePlayer(i, ($event.target as HTMLInputElement).value)"
        />
      </label>
    </div>

    <!-- Multiplayer: quizmaster vs pass-and-play (segmented, 2+ players only) -->
    <div v-if="store.setup.players >= 2" class="seg-row">
      <span class="seg-label">{{ t('starter.mode') }}</span>
      <div class="seg" role="group" :aria-label="t('starter.mode')">
        <button
          type="button"
          :class="store.mode === 'quizmaster' ? 'on' : null"
          :aria-pressed="store.mode === 'quizmaster'"
          @click="store.setMultiplayerMode('quizmaster')"
        >
          {{ t('starter.quizmaster') }}
        </button>
        <button
          type="button"
          :class="store.mode === 'pass-and-play' ? 'on' : null"
          :aria-pressed="store.mode === 'pass-and-play'"
          :disabled="store.setup.players > PASS_AND_PLAY_MAX"
          :title="store.setup.players > PASS_AND_PLAY_MAX ? t('starter.passPlayCapped') : undefined"
          @click="store.setMultiplayerMode('pass-and-play')"
        >
          {{ t('starter.passPlay') }}
        </button>
      </div>
    </div>

    <!-- Difficulty selector (segmented): Any = mixed difficulties (default) -->
    <div class="seg-row">
      <span class="seg-label">{{ t('starter.difficulty') }}</span>
      <div class="seg seg-difficulty" role="group" :aria-label="t('starter.difficulty')">
        <button
          v-for="level in difficulties"
          :key="level ?? 'any'"
          type="button"
          :class="diffOn(level) ? 'on' : null"
          :aria-pressed="diffOn(level)"
          @click="store.setSetup({ difficulty: level })"
        >
          {{ t(level ? `difficulty.${level}` : 'difficulty.any') }}
        </button>
      </div>
    </div>

    <!-- Quizmaster open-answer toggle -->
    <label v-if="store.mode === 'quizmaster'" class="toggle">
      <input
        type="checkbox"
        :checked="store.setup.hideChoices"
        @change="store.setSetup({ hideChoices: ($event.target as HTMLInputElement).checked })"
      />
      <span class="toggle-track" aria-hidden="true"><span class="toggle-knob"></span></span>
      <span class="toggle-label">{{ t('starter.hideChoices') }}</span>
    </label>

    <!-- Weighted scoring toggle (all modes) -->
    <label class="toggle">
      <input
        type="checkbox"
        :checked="store.setup.weightByDifficulty"
        @change="store.setSetup({ weightByDifficulty: ($event.target as HTMLInputElement).checked })"
      />
      <span class="toggle-track" aria-hidden="true"><span class="toggle-knob"></span></span>
      <span class="toggle-label">{{ t('starter.weightByDifficulty') }}</span>
    </label>

    <!-- Category multi-select chips -->
    <div class="chips-row">
      <span class="seg-label">{{ t('starter.chooseCategory') }}</span>
      <div class="chips" role="group" :aria-label="t('starter.chooseCategory')">
        <!-- The represented default (UX review t_d722a575): no category
             picked (empty setup.categories) means every category plays, and
             the row must show that value like every neighboring control
             does. The All chip is .on exactly when the selection is empty;
             tapping it, or deselecting the last picked category, returns
             the row to this default. -->
        <button
          type="button"
          class="all-categories"
          :class="store.setup.categories.length === 0 ? 'on' : null"
          :aria-pressed="store.setup.categories.length === 0"
          @click="chooseAllCategories"
        >
          {{ allCategoriesLabel }}
        </button>
        <button
          v-for="category in visibleCategories"
          :key="category"
          type="button"
          :class="store.setup.categories.includes(category) ? 'on' : null"
          :aria-pressed="store.setup.categories.includes(category)"
          @click="toggleCategory(category)"
        >
          {{ categoryCountLabel(category) }}
        </button>
      </div>
    </div>

    <!-- Question count selector (segmented) -->
    <div class="seg-row">
      <span class="seg-label">{{ t('starter.questionCount') }}</span>
      <div class="seg seg-counts" role="group" :aria-label="t('starter.questionCount')">
        <button
          v-for="n in questionCounts"
          :key="n"
          type="button"
          :class="store.setup.count === n ? 'on' : null"
          :aria-pressed="store.setup.count === n"
          @click="store.setSetup({ count: n })"
        >
          {{ n }}
        </button>
      </div>
    </div>
    <!-- Zero-match filter: Start is disabled and this explains why -->
    <!-- The selected language's bank is fetched on demand: Start waits for it,
         and a failed fetch offers a retry instead of a misleading no-match -->
    <p v-if="store.bankLoading" class="no-match" role="status">{{ t('starter.bankLoading') }}</p>
    <p v-else-if="store.bankError" class="no-match" role="alert">
      {{ t('starter.bankError') }}
      <button type="button" class="bank-retry" @click="store.loadBank(store.setup.lang)">
        {{ t('starter.bankRetry') }}
      </button>
    </p>
    <!-- Zero-match filter: Start is disabled and this explains why -->
    <p v-else-if="!store.hasQuestions" class="no-match" role="status">
      {{ t('starter.noMatch') }}
      <small>{{ t('starter.noMatchHint') }}</small>
    </p>
    <!-- Launch button: clearly differentiated primary action, always last -->
    <button class="start" :disabled="!store.hasQuestions || store.bankLoading || store.bankError" @click="startGame">
      {{ t('starter.start') }}
    </button>

    <!-- Custom banks: the shipped one-click banks plus the bring-your-own
         loader, folded by default below the launch button (owner request) so
         the Starter stays clean. Shipped banks load in place through the same
         ?bank= plumbing the bootstrap uses (no navigation); the file/paste
         loader is unchanged. Both paths report through one shared status
         line and error list, and a load still rewrites the setup above
         (language, categories, count). -->
    <button
      type="button"
      class="custom-fold"
      :aria-expanded="customOpen"
      aria-controls="custom-deck-panel"
      @click="toggleCustomFold"
    >
      {{ t('starter.customDeck') }}
    </button>
    <div v-if="customOpen" id="custom-deck-panel" class="chips-row custom-deck">
      <p class="custom-lead">{{ t('starter.customShipped') }}</p>
      <div class="chips shipped-banks" role="group" :aria-label="t('starter.customShipped')">
        <button
          v-for="quiz in customQuizzes"
          :key="quiz.file"
          type="button"
          :disabled="deckBusy"
          @click="loadShippedBank(quiz.file)"
        >
          {{ bankCountLabel(quiz.name, quiz.file) }}
        </button>
      </div>
      <p class="links-title">{{ t('starter.linksTitle') }}</p>
      <ul class="deck-links">
        <li v-for="quiz in customQuizzes" :key="quiz.file">
          <span class="deck-link-name">{{ quiz.name }}</span>
          <template v-if="shippedDeckLink(quiz.file)">
            <a class="deck-link" :href="shippedDeckLink(quiz.file)!.url">{{ shippedDeckLink(quiz.file)!.url }}</a>
            <button type="button" class="deck-link-copy" @click="copyLink(quiz.file, shippedDeckLink(quiz.file)!.url)">
              {{ copiedKey === quiz.file ? t('starter.linkCopied') : t('starter.linkCopy') }}
            </button>
            <small v-if="shippedDeckLink(quiz.file)!.long" class="deck-link-warn">
              {{ t('starter.linkLong', { n: shippedDeckLink(quiz.file)!.length }) }}
            </small>
          </template>
          <small v-else class="deck-link-pending">{{ t('starter.linkPreparing') }}</small>
        </li>
        <li v-if="ownLink" class="own-link">
          <span class="deck-link-name">{{ t('starter.linkOwn') }}</span>
          <a class="deck-link" :href="ownLink.url">{{ ownLink.url }}</a>
          <button type="button" class="deck-link-copy" @click="copyLink('own', ownLink.url)">
            {{ copiedKey === 'own' ? t('starter.linkCopied') : t('starter.linkCopy') }}
          </button>
          <small v-if="ownLink.long" class="deck-link-warn">{{ t('starter.linkLong', { n: ownLink.length }) }}</small>
        </li>
      </ul>
      <p v-if="copyStatus" class="custom-status" role="status">{{ copyStatus }}</p>
      <p class="custom-lead">{{ t('starter.customOwn') }}</p>
      <label class="custom-file">
        <input type="file" accept=".json,application/json" @change="onFile" />
        <span>{{ t('starter.customFile') }}</span>
      </label>
      <textarea
        v-model="deckText"
        rows="3"
        spellcheck="false"
        :placeholder="t('starter.customPaste')"
        :aria-label="t('starter.customOwn')"
      ></textarea>
      <button type="button" class="custom-load" :disabled="deckText.trim() === '' || deckBusy" @click="loadPasted">
        {{ t('starter.customLoad') }}
      </button>
      <p v-if="deckStatus" class="custom-status" :class="deckBusy ? null : deckOk ? 'ok' : 'bad'" role="status">
        {{ deckStatus }}
      </p>
      <ul v-if="deckErrors.length > 0" class="custom-errors">
        <li v-for="(error, i) in deckErrors" :key="i">{{ error }}</li>
      </ul>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useGameStore, MAX_PLAYERS, PASS_AND_PLAY_MAX, peekSavedGame, type GameSetup } from '../store/store'
import { t, categoryLabel, customLoadedStatus } from '../locales'
import {
  BANK_MAX_BYTES,
  bankLabel,
  loadCustomBankParam,
  loadCustomBankText,
  presetSetup,
  setCustomBank,
  type CustomBankResult,
} from '../customBank'
import { categoryCounts } from '../questions/questionBank'
import { bankCountLabel, loadBankCounts } from '../bankCounts'
import { customQuizzes } from '../shippedBanks'
import { buildDeckLink, copyText, loadShippedDeckLinks, shippedDeckLink, type DeckLink } from '../deckLink'
import type { Category, Difficulty, Lang } from '../questions/schema'

const store = useGameStore()

const languages: Lang[] = ['en', 'fr']
const difficulties: (Difficulty | undefined)[] = [undefined, 1, 2, 3]

// 'Any' is the undefined difficulty. The old inline binding compared
// (difficulty ?? null) against the raw level, so at the default it evaluated
// null === undefined and the effective selection ('Any') rendered with no
// visible selected state and aria-pressed=false (issue #86). Normalizing
// BOTH sides through ?? null makes undefined match undefined.
function diffOn(level: Difficulty | undefined): boolean {
  return (store.setup.difficulty ?? null) === (level ?? null)
}

// Game lengths. BASE_COUNTS are offered in every mode; QUIZMASTER_COUNTS
// serve hosted quiz nights (30/40-question games, answers on paper) and are
// offered only in quizmaster mode AND only when the pool the current
// selection can actually draw (language + categories + difficulty) fills
// them: a chip that promises 40 must never draw fewer.
const BASE_COUNTS = [5, 10, 15, 20]
const QUIZMASTER_COUNTS = [30, 40]
// Category chip visibility gate (issue #147): a chip renders only when the
// category's FULL unfiltered per-language pool can fill the largest game
// offered in EVERY mode (the BASE_COUNTS max, still 20). The quizmaster-only
// 30/40 are gated separately on the live selection pool below, so pools that
// serve the base 20 keep their chips even when they cannot serve 40.
const CHIP_MIN_POOL = Math.max(...BASE_COUNTS)
const maxPlayers = MAX_PLAYERS
// Read once on mount; starting a new game discards the save
const saved = ref(peekSavedGame())

// Custom deck fold: collapsed by default so the Starter stays clean; the
// loader state below survives folding (v-if only unmounts the DOM, not refs)
const customOpen = ref(false)

// Expanding the fold also kicks the shipped-bank count fetch: lazily, so
// players who never open the fold never pay for the bank fetches, and the
// chips show their real "(N)" counts as soon as they are known (the cache is
// shared with the About list, so whichever opens first pays once).
function toggleCustomFold() {
  customOpen.value = !customOpen.value
  if (customOpen.value) {
    void loadBankCounts()
    void loadShippedDeckLinks()
  }
}

// Share links: each shipped quiz has one (built lazily above); a deck the
// player pastes or uploads gets its own once it loads. Copy feedback is both
// on the button ("Link copied!", 2 s) and in a status line for screen readers.
const ownLink = ref<DeckLink | null>(null)
const copiedKey = ref<string | null>(null)
const copyStatus = ref('')
let copiedTimer: ReturnType<typeof setTimeout> | undefined

async function copyLink(key: string, url: string) {
  clearTimeout(copiedTimer)
  if (await copyText(url)) {
    copiedKey.value = key
    copyStatus.value = t('starter.linkCopied')
    copiedTimer = setTimeout(() => {
      copiedKey.value = null
      copyStatus.value = ''
    }, 2000)
  } else {
    copiedKey.value = null
    copyStatus.value = t('starter.linkCopyFailed')
  }
}

// Link for the deck text the player just supplied; any failure (the deck
// itself already reported its own errors) simply leaves no link.
async function setOwnLink(text: string, ok: boolean) {
  ownLink.value = null
  if (!ok) return
  try {
    ownLink.value = await buildDeckLink(text)
  } catch {
    // not JSON: no link
  }
}

// Custom deck loader state (paste box + file picker share one outcome line).
// deckBusy covers the shipped-bank fetch: chips and the load button disable,
// the status line turns neutral, and concurrent loads are refused.
const deckText = ref('')
const deckStatus = ref('')
const deckOk = ref(false)
const deckErrors = ref<string[]>([])
const deckLoaded = ref(false)
const deckBusy = ref(false)
// Setup as it was before the first deck load overwrote it, so a later FAILED
// load can restore the FULL pre-deck state (lang and count included): a half
// reset left the failed deck's preset in place, e.g. lang 'fr' and count 3
// with no matching count chip while Start silently drew 3.
let preDeckSetup: GameSetup | null = null

// Registers a parsed deck: into the bank module, then the store preset (same
// sequence as the ?bank= bootstrap in main.ts), then the reactive nudge that
// makes bank-derived getters (category chips) recompute. Errors never throw:
// they land in the readable status line.
function applyDeck(result: CustomBankResult) {
  deckErrors.value = result.errors
  if (result.questions.length === 0) {
    // A failed load must not leave a previously loaded deck active behind a
    // "nothing loaded" message: clear it and restore the full pre-deck setup,
    // not just the categories.
    if (deckLoaded.value) {
      setCustomBank([])
      store.setSetup(preDeckSetup ?? { categories: [] })
      store.noteBankChanged()
      deckLoaded.value = false
    }
    deckOk.value = false
    // A valid but empty bank is not a parse failure: report its true count
    // ("Loaded 0 questions") instead of the generic failure message, so the
    // status line never misstates how many questions the bank holds.
    deckStatus.value = result.errors.length === 0 ? customLoadedStatus(0) : t('starter.customFailed')
    return
  }
  // Snapshot the player's own setup once, before the first deck overwrites
  // it. Later loads preset on top of a deck, never on top of the snapshot.
  if (!deckLoaded.value) preDeckSetup = { ...store.setup }
  setCustomBank(result.questions, result.name)
  store.setSetup(presetSetup(result.questions))
  store.noteBankChanged()
  deckLoaded.value = true
  deckOk.value = true
  deckStatus.value = customLoadedStatus(result.questions.length)
}

// Shipped banks load in place: the click synthesizes the same ?bank= href the
// About panel links to and funnels it through loadCustomBankParam, so fetch,
// timeout, size cap, bank naming and the setup presets are exactly what the
// bootstrap runs. No navigation, no reload: the outcome lands in the shared
// status line, and a failed load after a deck triggers the full restore.
async function loadShippedBank(file: string) {
  if (deckBusy.value) return
  deckBusy.value = true
  deckOk.value = false
  deckErrors.value = []
  deckStatus.value = t('starter.customLoading')
  const href = new URL(`?bank=${file}`, window.location.href).href
  const result = await loadCustomBankParam(href)
  deckBusy.value = false
  applyDeck(
    result ?? {
      questions: [],
      errors: ['bank fetch failed: no bank parameter'],
      source: file,
      name: bankLabel(file),
      remote: false,
    },
  )
}

// Uploaded decks are player-supplied: a failed read or a huge file must land
// in the status line, never as an unhandled rejection, and the input must be
// reset either way so the same file can be re-chosen. The size cap matches
// the ?bank= body cap; bigger files are rejected before text() reads them.
async function onFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (deckBusy.value) {
    input.value = '' // allow re-choosing the same file once the fetch settles
    return
  }
  if (!file) return
  const failed = (message: string) =>
    applyDeck({ questions: [], errors: [message], source: file.name, name: bankLabel(file.name), remote: false })
  try {
    if (file.size > BANK_MAX_BYTES) {
      failed(`file is too large (${file.size} bytes; limit ${BANK_MAX_BYTES})`)
    } else {
      const text = await file.text()
      applyDeck(await loadCustomBankText(text, file.name))
      await setOwnLink(text, deckOk.value)
    }
  } catch (e) {
    failed((e as Error).message)
  } finally {
    input.value = '' // allow re-choosing the same file later
  }
}

async function loadPasted() {
  const text = deckText.value.trim()
  if (!text) return
  applyDeck(await loadCustomBankText(text))
  await setOwnLink(text, deckOk.value)
}

// Category multi-select chips carry their live supply count ("Geography (12)"),
// the same "name (N)" shape the shipped-bank chips show. The counts mirror the
// draw filter (lang + selected difficulty) over the active pool, so the number
// is what the category can actually contribute to the round being set up.
// bankEpoch is read inside the computed so a custom-bank load recomputes:
// pinia cannot see loadAllQuestions' custom-bank state (same trick the
// store's categories getter uses).
const catCounts = computed(() => {
  void store.bankEpoch
  return categoryCounts(store.setup.lang, store.setup.difficulty)
})

// Offered game lengths (host pack): the base list in every mode, plus the
// quizmaster-only 30/40 when the pool the CURRENT selection can draw fills
// them. The supply mirrors the draw filter exactly (catCounts is per
// category under lang + difficulty, summed over the selected categories, or
// over every category when the selection is empty, the same "All plays
// everything" rule the All chip's label uses).
const questionCounts = computed<number[]>(() => {
  if (store.mode !== 'quizmaster') return BASE_COUNTS
  const selection = store.setup.categories
  const supply = (
    selection.length === 0
      ? Object.values(catCounts.value)
      : selection.map((category) => catCounts.value[category] ?? 0)
  ).reduce((sum, n) => sum + n, 0)
  return [...BASE_COUNTS, ...QUIZMASTER_COUNTS.filter((n) => n <= supply)]
})

// The offered list can shrink under a selected count: a mode change, a
// category deselection, a difficulty that drops the pool below 30/40, or a
// bank change. A count chip that vanished must not keep promising its
// number silently (Start would draw a game the UI never offered), so the
// setup count falls back to the largest still-offered count at or below it.
watch(
  questionCounts,
  (counts) => {
    if (counts.includes(store.setup.count)) return
    const fallback = [...counts].reverse().find((n) => n <= store.setup.count)
    store.setSetup({ count: fallback ?? counts[counts.length - 1] })
  },
  { immediate: true },
)

// Visibility gate input: the category's FULL unfiltered per-language pool
// (categoryCounts with no difficulty argument). Under a difficulty filter
// real categories legitimately dip below the threshold (music fr at hard is
// 12, technology en at hard is 10) and must stay visible, while a small
// worked example (fr course-materials, full pool 6) must disappear at every
// difficulty setting. Only VISIBILITY is gated: the chip label keeps using
// the difficulty-filtered catCounts. 'custom' is exempt: its chip exists
// only because the player deliberately loaded that deck, and the load
// presets the count to what the deck can actually draw (presetSetup), so a
// short game there is never silent.
const fullPoolCounts = computed(() => {
  void store.bankEpoch
  return categoryCounts(store.setup.lang)
})

const visibleCategories = computed(() =>
  store.categories.filter(
    (category) => category === 'custom' || (fullPoolCounts.value[category] ?? 0) >= CHIP_MIN_POOL,
  ),
)

function categoryCountLabel(category: Category): string {
  const n = catCounts.value[category]
  const label = categoryLabel(category)
  return n === undefined ? label : `${label} (${n})`
}

// The All chip carries the same draw-filter count the category chips do,
// summed over every category the pool holds: with an empty selection the
// draw is not limited to the chips' visible categories (the #147 gate hides
// small pools from the row but All still plays them), so the number is what
// Start can actually draw. Countless pools fall back to the bare label, the
// same way a zero-supply category chip renders without "(N)".
const allCategoriesLabel = computed(() => {
  const n = Object.values(catCounts.value).reduce((sum, count) => sum + count, 0)
  const label = t('starter.allCategories')
  return n === 0 ? label : `${label} (${n})`
})

// Back to the represented default: an empty selection draws every category
// the pool holds, which the All chip now shows as the row's active value.
function chooseAllCategories() {
  store.setSetup({ categories: [] })
}

// Toggle a category in the multi-select (empty list = all categories, shown
// by the All chip's .on state)
function toggleCategory(category: Category) {
  const chosen = store.setup.categories
  const next = chosen.includes(category) ? chosen.filter((c) => c !== category) : [...chosen, category]
  store.setSetup({ categories: next })
}

function chooseLang(lang: Lang) {
  store.setSetup({ lang, categories: [] })
}

function startGame() {
  store.startGame()
  closeAbout()
}

function resumeGame() {
  if (!store.resumeGame()) {
    saved.value = null
    return
  }
  closeAbout()
}

// Close About menu if open
function closeAbout() {
  if (store.aboutShow) {
    store.aboutToggle()
  }
}
</script>

<style lang="scss" scoped>
@use '../styles/variables' as *;

@media (max-width: 600px) {
  section {
    padding: 0 2.5%;
  }
}

// Segmented settings rows: label left, all options always visible
.seg-row {
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: 0.75em;
  justify-content: center;
  max-width: 400px;
  width: 100%;
}

.seg-label {
  background: var(--c-shade);
  border-radius: 12px;
  font-size: 1em;
  min-width: 110px;
  padding: 0.2em 0.5em;
  text-align: right;
}

.seg {
  background: rgba(0, 0, 0, 0.2);
  border-radius: 12px;
  display: flex;
  flex: 1;
  flex-wrap: wrap;
  gap: 4px;
  padding: 4px;

  button {
    background: transparent;
    border: 2px solid transparent;
    border-radius: 9px;
    color: var(--c-ink);
    flex: 1;
    font-size: 1em;
    margin: 0;
    max-width: none;
    min-height: 44px;
    padding: 0.4em 0.6em;
    transition: background 0.2s ease;
    width: auto;

    &.on {
      background: var(--c-correct);
      color: var(--c-on-signal);
      font-weight: bold;
    }
  }
}

// Difficulty is the one seg whose option words (Any/Easy/Medium/Hard) cannot
// share a 4-across flex row with the label at mobile widths: Medium hit its
// min-content width and pushed Hard onto a stretched, mostly empty second
// row (issue #86). A fixed 2x2 grid keeps all four options equal-width and
// the block compact at every viewport.
.seg-difficulty {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
}

// Players is the one seg with EIGHT options: at mobile widths eight chips
// cannot share the label's row without wrapping an odd remainder (the host
// pack lifted the cap to 8, and flex: 1 stretched the wrapped lone "8" to
// full width). Same treatment as difficulty above: a fixed grid, 2x4 equal
// chips beside the label at every viewport.
.seg-players {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
}

// Question counts take the same grid: the base four stay one row of 4 in
// every mode, and the quizmaster-only 30/40 land as two equal chips on a
// second row instead of stretching a lone wrapped chip to full width.
.seg-counts {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
}

// Category multi-select chips: tap toggles on/off
.chips-row {
  display: flex;
  flex-direction: column;
  gap: 0.5em;
  max-width: 400px;
  width: 100%;

  .seg-label {
    text-align: center;
  }
}

.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5em;
  justify-content: center;

  button {
    // Functional text on the gradient rides the shade backing (policy in
    // themes.css): bare, the ink measured 3.76:1/3.85:1 on the default
    // stops; backed, 5.49:1/5.60:1 (F6, pinned in theme.test.ts).
    background: var(--c-shade);
    border: 2px solid var(--c-ink);
    border-radius: 999px;
    color: var(--c-ink);
    font-size: 1em;
    margin: 0;
    max-width: none;
    min-height: 44px;
    padding: 0.4em 1.1em;
    transition: all 0.2s ease;
    width: auto;

    &.on {
      background: var(--c-correct);
      border-color: var(--c-correct);
      color: var(--c-on-signal);
      font-weight: bold;
    }
  }
}

@media (hover: hover) {
  .seg button:hover {
    background: var(--c-glass);
    border-color: transparent;
    color: var(--c-ink);
  }

  .chips button:hover {
    background: var(--c-glass);
    border-color: var(--c-ink);
    color: var(--c-ink);
  }

  .seg button.on:hover {
    background: var(--c-correct);
    border-color: transparent;
    color: var(--c-on-signal);
  }

  .chips button.on:hover {
    background: var(--c-correct);
    border-color: var(--c-correct);
    color: var(--c-on-signal);
  }
}
// Launch button: differentiated primary action
.start {
  background-color: var(--c-correct);
  border: 2px solid var(--c-correct);
  color: var(--c-on-signal);
  font-size: 1.5em;
  font-weight: bold;
  max-width: none;
}

.start:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

// Zero-match explanation, shown above the disabled Start button
.no-match {
  color: var(--c-accent);
  font-weight: bold;
  margin: 0.5em 0;
  text-align: center;

  small {
    display: block;
    font-weight: normal;
  }
}

@media (hover: hover) {
  .start:hover,
  .start:active {
    background-color: var(--c-correct);
    border: 2px solid var(--c-correct);
    color: var(--c-on-signal);
  }
}

// Resume button: same primary look as Start, with a small hint line
.resume {
  margin-bottom: 0.5em;

  small {
    display: block;
    font-size: 0.55em;
    font-weight: normal;
  }
}

// Editable player names
.names {
  display: flex;
  flex-direction: column;
  width: 90%;
  max-width: 400px;

  input {
    border: 2px solid var(--c-ink);
    border-radius: 12px;
    background: var(--c-surface);
    color: var(--c-on-surface);
    font-family: 'Quicksand', sans-serif;
    font-size: 1em;
    margin: 0.25em 0;
    padding: 0.6em 1em;
    text-align: center;
  }
}

// Setup toggles (hide choices, weighted scoring)
// F11 (UX review 0398a05): the 22x22 native checkbox clashed with the fully
// custom pill UI. The native input stays the accessibility anchor (role,
// label text via the wrapping label, Space toggling) but is visually hidden;
// the look moves to a track/knob switch in the .seg grammar: shade pill
// track, ink knob, correct/on-signal when checked. The tap target is the
// whole label row (min-height 44px per the #86 policy), not the switch.
.toggle {
  align-items: center;
  display: flex;
  font-size: 1.1em;
  gap: 0.5em;
  margin: 0.25em 0;
  min-height: 44px;
  position: relative;

  // Label text rides the shade backing per the gradient-text policy
  // (themes.css): bare, the ink measured 3.76:1/3.85:1 on the default
  // stops (F6); backed, the per-scheme assertions in theme.test.ts
  // guarantee >= 4.5:1. Same pill backing as .seg-label.
  .toggle-label {
    background: var(--c-shade);
    border-radius: 12px;
    padding: 0.2em 0.5em;
  }

  input {
    // Keep the input focusable for keyboard/AT while invisible; without
    // top/left it stays at its layout position, so focusing it never
    // scrolls the page (same pattern as the custom-file input).
    position: absolute;
    width: 1px;
    height: 1px;
    opacity: 0;
  }

  .toggle-track {
    background: rgba(0, 0, 0, 0.2);
    border-radius: 999px;
    box-sizing: border-box;
    flex: none;
    height: 26px;
    position: relative;
    transition: background 0.2s ease;
    width: 48px;

    .toggle-knob {
      background: var(--c-ink);
      border-radius: 100%;
      height: 20px;
      left: 3px;
      position: absolute;
      top: 3px;
      transition:
        left 0.2s ease,
        background 0.2s ease;
      width: 20px;
    }
  }

  input:checked + .toggle-track {
    background: var(--c-correct);

    .toggle-knob {
      background: var(--c-on-signal);
      left: 25px;
    }
  }

  // Focus lands on the hidden 1px input, which cannot carry a visible ring:
  // surface the keyboard focus state on the track instead.
  input:focus-visible + .toggle-track {
    outline: 3px solid var(--c-btn-accent);
    outline-offset: 2px;
  }
}

// Fold toggle: secondary control below the Start button, chevron via CSS
.custom-fold {
  background: rgba(0, 0, 0, 0.2);
  border: 2px solid transparent;
  border-radius: 9px;
  color: var(--c-ink);
  font-size: 1em;
  margin: 0.5em 0 0;
  max-width: none;
  min-height: 44px;
  padding: 0.4em 1.1em;
  transition: background 0.2s ease;

  &::after {
    content: '▸';
    display: inline-block;
    margin-left: 0.5em;
    transition: transform 0.2s ease;
  }

  &[aria-expanded='true']::after {
    transform: rotate(90deg);
  }
}

// Custom deck loader: shipped-bank chips + file button + paste box + load
// button, outcome line and per-question errors below. File input is native
// but visually replaced by its styled label span (the label wraps the input,
// so taps still work).
.custom-deck {
  margin-top: 0.4em;

  // Sub-block leads mirror About's small accent lead styling
  .custom-lead,
  .links-title {
    color: var(--c-accent);
    font-size: 0.85em;
    margin: 0.25em 0 0;
  }

  // Shipped-bank chips reuse the pill styling; a fetch in flight disables
  // them (and the load button below) so loads never run concurrently
  .shipped-banks button:disabled {
    opacity: 0.4;
  }

  textarea {
    border: 2px solid var(--c-ink);
    border-radius: 12px;
    box-sizing: border-box;
    background: var(--c-surface);
    color: var(--c-on-surface);
    font-family: 'Quicksand', sans-serif;
    font-size: 0.9em;
    margin: 0.25em 0;
    padding: 0.6em 1em;
    width: 100%;

    &::placeholder {
      color: var(--c-accent-strong);
    }
  }

  .custom-file {
    cursor: pointer;

    input {
      // Keep the input focusable for keyboard/AT while invisible
      position: absolute;
      width: 1px;
      height: 1px;
      opacity: 0;
    }

    span {
      background: rgba(0, 0, 0, 0.2);
      border: 2px solid transparent;
      border-radius: 9px;
      color: var(--c-ink);
      display: inline-block;
      font-size: 1em;
      min-height: 44px;
      padding: 0.4em 1.1em;
      transition: background 0.2s ease;
    }
  }

  .custom-load {
    background: rgba(0, 0, 0, 0.2);
    border: 2px solid transparent;
    border-radius: 9px;
    color: var(--c-ink);
    font-size: 1em;
    margin: 0;
    max-width: none;
    min-height: 44px;
    padding: 0.4em 1.1em;
    width: auto;

    &:disabled {
      opacity: 0.4;
    }
  }

  // Share links: one row per quiz, name above a wrapping URL and a copy button
  .deck-links {
    font-size: 0.85em;
    list-style: none;
    margin: 0.25em 0;
    padding: 0;
    text-align: left;

    li {
      margin: 0 0 0.7em;
    }

    .deck-link-name {
      display: block;
      font-weight: bold;
    }

    .deck-link {
      color: var(--c-ink);
      display: block;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .deck-link-copy {
      background: rgba(0, 0, 0, 0.2);
      border: 2px solid transparent;
      border-radius: 9px;
      color: var(--c-ink);
      font-size: 1em;
      margin: 0.2em 0 0;
      max-width: none;
      min-height: 44px;
      padding: 0.3em 1em;
      width: auto;
    }

    .deck-link-warn,
    .deck-link-pending {
      display: block;
      opacity: 0.85;
    }
  }

  .custom-status {
    margin: 0.25em 0 0;
    font-weight: bold;

    &.ok {
      color: var(--c-ink);
    }

    &.bad {
      color: var(--c-ink);
    }
  }

  .custom-errors {
    color: var(--c-ink);
    font-size: 0.85em;
    margin: 0.25em 0 0;
    padding-left: 1.2em;
    text-align: left;
  }
}

@media (hover: hover) {
  .custom-fold:hover,
  .custom-deck .custom-file span:hover,
  .custom-deck .custom-load:not(:disabled):hover,
  .custom-deck .deck-link-copy:hover {
    background: var(--c-glass);
    color: var(--c-ink);
  }
}
</style>
