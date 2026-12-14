<template>
  <div v-if="visible" class="consent-banner" role="region" :aria-label="t('consent.label')">
    <p class="consent-banner-text">{{ t('consent.text') }}</p>
    <div class="consent-banner-actions">
      <!-- Equal weight on purpose: declining must be as easy as accepting. -->
      <button type="button" class="consent-banner-btn" @click="decide(true)">
        {{ t('consent.accept') }}
      </button>
      <button type="button" class="consent-banner-btn" @click="decide(false)">
        {{ t('consent.decline') }}
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { t } from '../locales'
import { consent } from '../analytics'

// Shown only when GA is configured and no choice is stored yet. The banner
// hides itself after either button; the choice is persisted by consent.
const visible = ref(consent.needed())

function decide(accepted: boolean) {
  if (accepted) consent.grant()
  else consent.deny()
  visible.value = false
}
</script>

<style lang="scss" scoped>
.consent-banner {
  position: fixed;
  bottom: 0;
  left: 0;
  right: 0;
  z-index: 999;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75em;
  padding: 0.75em 1em;
  // Keep the controls above the home indicator in the installed standalone PWA.
  padding-bottom: calc(0.75em + env(safe-area-inset-bottom));
  background: #1e1e1e;
  color: #fff;
  font-size: 0.9rem;
  box-shadow: 0 -2px 8px rgba(0, 0, 0, 0.25);
}

.consent-banner-text {
  flex: 1 1 16em;
  min-width: 0;
  margin: 0;
}

.consent-banner-actions {
  display: flex;
  gap: 0.5em;
  flex-shrink: 0;
}

.consent-banner-btn {
  padding: 0.4em 0.9em;
  border: 1px solid #fff;
  border-radius: 4px;
  background: transparent;
  color: #fff;
  font: inherit;
  cursor: pointer;

  &:hover {
    background: rgba(255, 255, 255, 0.15);
  }
}
</style>
