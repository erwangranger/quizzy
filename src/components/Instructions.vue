<template>
  <div>
    <p class="howto">{{ t('instructions.quizmaster') }}</p>
    <p class="howto">{{ t('instructions.passPlay') }}</p>
    <p class="howto">{{ t('instructions.hideChoices') }}</p>
    <p class="joke">{{ t('instructions.body') }}</p>
  </div>
</template>

<script setup lang="ts">
import { t } from '../locales'
</script>

<style lang="scss" scoped>
div {
  background: var(--c-shade);
  border-radius: 12px;
  margin: 0 0 1em 0;
  padding: 0.4em 0.8em;
}

p {
  font-size: 1em;
  margin: 0 0 0.5em 0;
}

p.joke {
  font-size: 0.85em;
  margin-bottom: 0;
}

@media (max-width: 600px) {
  div {
    padding: 0 1em;
  }
}
</style>
