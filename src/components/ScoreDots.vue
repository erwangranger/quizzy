<template>
  <div class="score-dots">
    <div
      v-for="(player, p) in store.players"
      :key="p"
      class="droplet-container"
      :class="store.players.length > 1 ? 'multi' : 'single'"
    >
      <!-- Row label: with the roster cap lifted to 8 quizmaster teams, a
           stack of anonymous dot rows no longer maps to the teams (the
           marks pills and the tally carry names; this strip must too).
           Solo keeps no label: one row, nothing to tell apart. -->
      <span v-if="store.players.length > 1" class="who">{{ player.name }}</span>
      <!-- Shape plus colour: a drawn check / cross sits in each dot so the
           result never relies on green vs pink alone. -->
      <i
        v-for="(drop, i) in quantity"
        :key="i"
        class="droplet"
        :class="player.score.history[i]"
        role="img"
        :aria-label="label(player.score.history[i])"
        :title="label(player.score.history[i])"
        >{{ player.score.history[i]?.correct ? '✓' : player.score.history[i]?.incorrect ? '✗' : '' }}</i
      >
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useGameStore } from '../store/store'
import { t } from '../locales'

const store = useGameStore()

// Dots follow the rounds actually played; skipped questions show no dot
// (works for 1-8 players, one history row per player).
function label(result?: { correct?: boolean; incorrect?: boolean }) {
  return t(result?.correct ? 'scoredots.correct' : result?.incorrect ? 'scoredots.incorrect' : 'scoredots.pending')
}

const quantity = computed(() => Math.max(store.answeredTotal, 1))
</script>

<style lang="scss" scoped>
@use '../styles/variables' as *;

.score-dots {
  padding: 0 1em;
}

.droplet-container {
  align-items: center;
  display: flex;
  flex-direction: row;
  margin-bottom: 0.6em;
}

.who {
  color: var(--c-ink);
  flex: 0 0 7em;
  font-size: 0.9em;
  font-weight: bold;
  margin-right: 0.5em;
  width: 7em;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.droplet {
  background-color: whitesmoke;
  align-items: center;
  border-radius: 100%;
  color: var(--c-on-signal);
  display: inline-flex;
  font-size: 11px;
  font-style: normal;
  font-weight: bold;
  height: 16px;
  justify-content: center;
  margin: 0 4px;
  width: 16px;
}

.multi {
  justify-content: flex-start;
}

// 20 dots at 20px each overflow a 375px viewport; wrap instead of clipping
.droplet-container {
  flex-wrap: wrap;
  row-gap: 6px;
}

.correct {
  background-color: var(--c-correct);
}

.incorrect {
  background-color: var(--c-incorrect);
}
</style>
