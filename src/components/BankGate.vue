<template>
  <div class="modal fade-in" role="dialog" aria-modal="true" aria-labelledby="bank-gate-title">
    <div class="container slide-in">
      <!-- Remote deck, host not yet acknowledged: no question is shown. -->
      <template v-if="gate?.kind === 'ack'">
        <h1 id="bank-gate-title">{{ t('bank.gate.title', { host: gate.host }) }}</h1>
        <p>{{ t('bank.gate.body') }}</p>
        <button ref="primary" type="button" @click="acknowledgeBankGate()">{{ t('bank.gate.acknowledge') }}</button>
      </template>
      <!-- Remote deck failed to load: the error is shown and no game is offered. -->
      <template v-else-if="gate?.kind === 'error'">
        <h1 id="bank-gate-title">{{ t('bank.error.title') }}</h1>
        <p class="bank-gate-source">{{ t('bank.error.source', { source: gate.source }) }}</p>
        <ul class="bank-gate-errors">
          <li v-for="(line, i) in gate.errors" :key="i">{{ line }}</li>
        </ul>
        <button ref="primary" type="button" @click="leaveBank()">{{ t('bank.error.leave') }}</button>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { acknowledgeBankGate, bankGate } from '../customBank'
import { t } from '../locales'

const gate = computed(() => bankGate.value)
const primary = ref<HTMLButtonElement | null>(null)

onMounted(() => primary.value?.focus())

// Drops ?bank= from the address and reloads: the way out of a failed remote
// deck, which otherwise would gate the app on every visit.
function leaveBank(): void {
  const url = new URL(window.location.href)
  url.searchParams.delete('bank')
  window.location.assign(url.toString())
}
</script>

<style lang="scss" scoped>
.bank-gate-source {
  word-break: break-all;
}

.bank-gate-errors {
  text-align: left;
}
</style>
