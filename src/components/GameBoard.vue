<template>
  <section>
    <!-- Display player turn in multiplayer mode -->
    <div v-if="store.mode === 'pass-and-play' && !store.revealed" class="turnDisplay">
      <h2>{{ t('gameboard.turn', { name: currentName }) }}</h2>
    </div>
    <Questions />
    <ScoreDots />
    <StarPower />

    <!-- Pass-and-play interstitial: covers the board so the next player
         cannot see the previous answer. Solo skips it. -->
    <div
      v-if="showInterstitial"
      ref="interstitial"
      class="modal fade-in"
      role="dialog"
      aria-modal="true"
      :aria-labelledby="titleId"
    >
      <div class="interstitial-card slide-in">
        <h1 :id="titleId">{{ t('interstitial.passTo', { name: currentName }) }}</h1>
        <button ref="readyButton" @click="ready">{{ t('interstitial.ready') }}</button>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import Questions from './Questions.vue'
import ScoreDots from './ScoreDots.vue'
import StarPower from './StarPower.vue'
import { useGameStore } from '../store/store'
import { t } from '../locales'

const store = useGameStore()

const currentName = computed(() => store.players[store.answering]?.name ?? '')

// Shown after a player answers and before the next one is ready; not in solo
// play (one player, nothing to hide) and gone at the reveal.
const showInterstitial = computed(() => {
  return (
    store.isPassAndPlay() &&
    !store.solo &&
    !store.revealed &&
    store.isPaused &&
    store.answering > 0
  )
})

// Ready pressed: clear the previous player's button feedback and hand the
// phone over (the store unpauses).
function ready() {
  store.readyNext()
}

// Interstitial focus and inert. The dialog is modal: focus goes to its Ready
// button on show, and everything else in #app (header and Menu button
// included) becomes inert so Tab cannot reach the hidden page behind the
// overlay. Only elements that were not already inert are touched, so Vue's
// own :inert binding on Questions is left alone; they are restored on hide.
const titleId = useId()
const interstitial = ref<HTMLElement | null>(null)
const readyButton = ref<HTMLButtonElement | null>(null)
let inerted: HTMLElement[] = []

function inertOutsideDialog() {
  const modal = interstitial.value
  if (!modal) return
  const root: HTMLElement = document.getElementById('app') ?? document.body
  let node: HTMLElement = modal
  while (node !== root && node.parentElement) {
    const parent: HTMLElement = node.parentElement
    for (const sibling of Array.from(parent.children)) {
      if (sibling === node || !(sibling instanceof HTMLElement)) continue
      if (sibling.hasAttribute('inert')) continue
      sibling.setAttribute('inert', '')
      inerted.push(sibling)
    }
    node = parent
  }
}

function restoreInert() {
  for (const el of inerted) el.removeAttribute('inert')
  inerted = []
}

async function enterHandoff() {
  await nextTick()
  // The overlay may have closed again before the DOM caught up.
  if (!showInterstitial.value) return
  inertOutsideDialog()
  readyButton.value?.focus()
}

watch(showInterstitial, (show) => {
  if (show) void enterHandoff()
  else restoreInert()
})

onMounted(() => {
  if (showInterstitial.value) void enterHandoff()
})

onBeforeUnmount(restoreInert)

</script>

<style lang="scss" scoped>
@use '../styles/variables' as *;

h2 {
    font-weight: bold;
}

.turnDisplay {
  background-color: var(--c-surface);
  border-radius: 25px;
  color: var(--c-on-surface);
  margin-bottom: 2em;
  padding: 0.15em;
}

.modal {
  align-items: center;
  animation: fade-in .75s ease forwards; // defined in main.scss
  background-color: rgba(0, 0, 0, .5);
  display: flex;
  flex-direction: column;
  position: fixed;
  inset: 0;
  width: 100%;
  z-index: 9999;
}

.interstitial-card {
  background-color: var(--c-surface);
  border-radius: 25px;
  color: var(--c-on-surface);
  padding: 2em;
  width: 85%;

  h1 {
    color: var(--c-on-surface);
  }

  button {
    background-color: var(--c-btn-accent);
    border: 2px solid var(--c-btn-accent);
    color: var(--c-on-accent);
    width: 90%;
  }
}

.slide-in {
  animation: slide-in .75s ease forwards;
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

@media (max-width: 600px) {
  h2 {
    margin: 0;
  }

  .turnDisplay {
    border-radius: 0;
    margin: 0;
  }
}
</style>
