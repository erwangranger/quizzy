<template>
  <p class="tagline">{{ t('instructions.body') }}</p>
</template>

<script setup lang="ts">
import { t } from '../locales'
</script>

<style lang="scss" scoped>
// Issue #209: the multiplayer-mode help box moved to the About panel. Only
// the one-line tagline stays on the start screen, as a bare muted line.
p {
  color: var(--c-accent);
  font-size: 0.85em;
  margin: 0 0 1em 0;
}
</style>
