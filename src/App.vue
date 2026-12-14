<template>
  <div class="container">
    <button
      type="button"
      class="about-button"
      :aria-label="t('about.menu')"
      :aria-expanded="store.aboutShow"
      aria-controls="about-panel"
      @click="store.aboutToggle()"
    >
      <transition name="fade" mode="out-in">
        <i v-if="!store.aboutShow" key="menu" class="material-icons icon-menu" aria-hidden="true">menu</i>
        <i v-else key="close" class="material-icons icon-close" aria-hidden="true">close</i>
      </transition>
    </button>

    <main>
      <header :class="store.currentView === 'app-intro' ? 'grow' : 'small'">
        <h1>{{ t('app.title') }}</h1>
      </header>

      <transition name="expand" mode="out-in">
        <About v-if="store.aboutShow" />
      </transition>

      <!-- Primary page components -->
      <transition name="fade" mode="out-in">
        <!-- A remote ?bank= deck is gated before any view mounts (t_fcf9a351) -->
        <BankGate v-if="gateShow" key="bank-gate" />
        <Intro v-else-if="store.currentView === 'app-intro'" />
        <GameBoard v-else-if="store.currentView === 'app-game-board' && !store.isGameOver" />
      </transition>

      <GameOverModal v-if="store.isGameOver" />
    </main>
    <UpdatePrompt v-if="promptShow" @dismiss="promptDismiss" @refresh="onRefresh" />
    <ConsentBanner />
  </div>
</template>

<script setup lang="ts">
import About from './components/About.vue'
import GameBoard from './components/GameBoard.vue'
import GameOverModal from './components/GameOverModal.vue'
import Intro from './components/Intro.vue'
import { usePwaUpdate } from './composables/usePwaUpdate'
import UpdatePrompt from './components/UpdatePrompt.vue'
import ConsentBanner from './components/ConsentBanner.vue'
import BankGate from './components/BankGate.vue'
import { bankGate } from './customBank'
import { useGameStore } from './store/store'
import { t } from './locales'
import { analytics } from './analytics'
import { computed, watch } from 'vue'

const store = useGameStore()
const gateShow = computed(() => bankGate.value !== null)
const { promptShow, promptDismiss, updateSW } = usePwaUpdate()

// Virtual page_view per in-app screen transition (intro ↔ game board) and
// at game over — GA4 page reports read these; no URL change, no router.
watch(
  () => store.currentView,
  (view) => analytics.pageView(view),
)
watch(
  () => store.isGameOver,
  (over) => {
    if (over) analytics.pageView('game-over')
  },
)

function onRefresh() {
  // updateSW(true) only sends SKIP_WAITING; the generated worker has no
  // clientsClaim, so it never claims this open page and the plugin's
  // controlling-reload never fires. Reload ourselves: immediately on
  // takeover (controllerchange, once) or once skipWaiting has settled
  // (~3s fallback). The once-guard keeps exactly one reload.
  let reloaded = false
  const reload = () => {
    if (reloaded) return
    reloaded = true
    window.location.reload()
  }
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('controllerchange', reload, { once: true })
  }
  updateSW?.(true)
  promptDismiss()
  window.setTimeout(reload, 3000)
}
</script>

<style lang="scss">
@use './styles/variables' as *;

$header-shrink-scale: 0.66;

header {
  color: var(--c-ink);
  transform: scale(1); //width: 100%;
}

h1,
p {
  margin: 0;
}

main {
  align-items: center;
  animation: fade-in 1.5s ease; // defined in main.scss
  display: flex;
  flex-direction: column;
  justify-content: flex-start;
  height: 100%;
}

/* pwa-safe-area.test.ts asserts the literal offsets (.25em) in this rule. */
/* prettier-ignore */
.about-button {
  align-items: center;
  background-color: var(--c-panel);
  border: 2px solid var(--c-btn-accent);
  border-radius: 100%;
  color: inherit;
  cursor: pointer;
  display: flex;
  font: inherit;
  justify-content: center;
  margin: 0;
  padding: 0;
  position: fixed;
  // Installed PWA (apple meta tags + manifest display: standalone): with
  // viewport-fit=cover the page extends under the status bar and the notch.
  // The env() terms are 0 everywhere the inset does not exist, so browser
  // rendering is unchanged; the plain offsets stay as the fallback for
  // engines without env() support.
  right: .5em;
  right: calc(.5em + env(safe-area-inset-right));
  top: .25em;
  top: calc(.25em + env(safe-area-inset-top));
  // The global `button` rule transitions all properties; the old div snapped
  // instantly (e.g. theme switches recoloring var(--c-panel)). Keep that snap.
  transition: none;
  width: 40px;
  height: 40px;
  z-index: 1000;

  // The trigger was a plain div until the F4 a11y fix (real button with
  // aria-label/aria-expanded/aria-controls). The global `button` pill rule in
  // main.scss (padding 1em, margin .5em 0, on-surface ink, :hover recolor)
  // would reshape and recolor the 40px circle: re-assert the div's resting
  // look on hover/active so the visible styling does not change.
  //
  // Chrome's UA stylesheet boxes <button> as border-box, which would render
  // the 40px width/height INCLUDING the 2px borders (40px circle instead of
  // the div's 40px content + borders = 44px box). Pin the div-era sizing.
  box-sizing: content-box;
  appearance: none;
  &:hover,
  &:active {
    background-color: var(--c-panel);
    border: 2px solid var(--c-btn-accent);
    color: inherit;
  }
}

.container {
  width: 100%;

  // F10 (UX review 0398a05): the page used to end flush with the viewport's
  // bottom edge when scrolled to its end at 1280x800 — the reviewer measured
  // a trailing empty tail with zero bottom breathing room. A bottom inset on
  // the container gives the scrolled-to-end state visible padding below the
  // last control (the custom-banks fold) instead of content glued to the
  // edge. The inset cannot move the Start button (it only adds trailing
  // space) and must stay small so it does not create a scrollbar at heights
  // where the page fit without one.
  // Safe areas (issue #187): with viewport-fit=cover the installed page
  // extends under the home indicator, the status bar and (in landscape) the
  // notch. env() is 0 wherever no inset exists, so browser rendering is
  // unchanged; the plain 2em stays as the env() fallback.
  padding-bottom: 2em;
  padding-bottom: calc(2em + env(safe-area-inset-bottom));
  padding-top: env(safe-area-inset-top);
  padding-right: env(safe-area-inset-right);
  padding-left: env(safe-area-inset-left);
}

.icon-menu,
.icon-close {
  transition: all 0.3s ease;

  &:hover {
    color: var(--c-ink);
  }
}

.grow {
  animation: grow 0.5s ease forwards;
}

.small {
  animation: squeeze 0.5s ease forwards;
}

@keyframes grow {
  from {
    transform: scale($header-shrink-scale);
    padding: 0.25em 0;
  }
  to {
    transform: scale(1);
    padding: 1em;
  }
}

@keyframes squeeze {
  from {
    transform: scale(1);
    padding: 1em;
  }
  to {
    transform: scale($header-shrink-scale);
    padding: 0.5em 0;
  }
}

.expand-enter-active {
  animation: open 0.75s ease forwards;
}

.expand-leave-active {
  animation: close 0.5s ease forwards;
}
</style>
