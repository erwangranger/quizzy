<template>
  <div>
    <div
      class="droplet-container"
      v-for="(player, p) in store.players"
      :key="p"
      :class="store.players.length > 1 ? 'multi' : 'single'"
    >
      <!-- Row label: with the roster cap lifted to 8 quizmaster teams, a
           stack of anonymous dot rows no longer maps to the teams (the
           marks pills and the tally carry names; this strip must too).
           Solo keeps no label: one row, nothing to tell apart. -->
      <span v-if="store.players.length > 1" class="who">{{ player.name }}</span>
      <i
      class="droplet"
      v-for="(drop, i) in quantity"
      :key="i"
      :class="player.score.history[i]"></i>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useGameStore } from '../store/store'

const store = useGameStore()

// Dots follow the rounds actually played; skipped questions show no dot
// (works for 1-8 players, one history row per player).
const quantity = computed(() => Math.max(store.answeredTotal, 1))
</script>

<style lang="scss" scoped>
@use '../styles/variables' as *;

.droplet-container {
  display: flex;
  flex-direction: row;
  margin-bottom: 2em;
}

.who {
  color: var(--c-on-surface);
  flex: 0 0 auto;
  font-size: 0.9em;
  margin-right: 0.5em;
  max-width: 9em;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.droplet {
  background-color: whitesmoke;
  border-radius: 100%;
  margin: 0 5px;
  width: 10px;
  height: 10px;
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
