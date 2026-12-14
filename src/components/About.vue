<template>
  <div id="about-panel" class="about-panel">
    <!-- Version line stays flush against its tag: a leading newline would render as a space. -->
    <!-- prettier-ignore -->
    <p class="version">v{{ version }} · {{ t('about.contentUpdated', { date: contentDate }) }}<template v-if="newsHorizonDate"> · {{ t('about.newsHorizon', { date: newsHorizonDate }) }}</template><template v-if="bankSize !== null"> · {{ t('about.questionCount', { n: bankSize }) }}</template></p>
    <ul class="links">
      <li>
        <a href="https://github.com/erwangranger/quizzy" target="_blank" rel="noopener noreferrer" class="link-light">{{
          t('about.source')
        }}</a>
      </li>
      <li>
        <a
          href="https://github.com/erwangranger/quizzy/issues/new"
          target="_blank"
          rel="noopener noreferrer"
          class="link-light"
          >{{ t('about.issues') }}</a
        >
      </li>
      <li>
        <button type="button" class="link-light reset-seen" @click="resetSeen">{{ t('about.resetSeen') }}</button>
      </li>
    </ul>
    <div class="schemes">
      <p class="schemes-lead">{{ t('about.schemeLead') }}</p>
      <select class="scheme-select" :value="currentScheme" :aria-label="t('about.schemeLead')" @change="onSchemeChange">
        <option v-for="s in SCHEMES" :key="s.id" :value="s.id">{{ t(s.labelKey) }}</option>
      </select>
    </div>
    <div class="install">
      <p class="install-lead">{{ t('about.installLead') }}</p>
      <ul class="install-steps">
        <li>{{ t('about.installChrome') }}</li>
        <li>{{ t('about.installSafari') }}</li>
        <li>{{ t('about.installFirefox') }}</li>
      </ul>
      <p class="install-after">{{ t('about.installAfter') }}</p>
    </div>
    <div class="howto">
      <p class="howto-lead">{{ t('about.howtoLead') }}</p>
      <p>{{ t('instructions.quizmaster') }}</p>
      <p>{{ t('instructions.passPlay') }}</p>
      <p>{{ t('instructions.hideChoices') }}</p>
    </div>
    <p class="credit">
      {{ t('about.creditLead') }}
      <a
        href="https://github.com/Splode/open-trivia-app"
        target="_blank"
        rel="noopener noreferrer"
        class="link-light"
        >{{ t('about.creditName') }}</a
      >
    </p>
  </div>
</template>

<script setup lang="ts">
declare const __APP_VERSION__: string
declare const __CONTENT_DATE__: string

import { computed, onMounted, ref } from 'vue'
import { t, activeLocale } from '../locales'
import { useGameStore } from '../store/store'
import { SCHEMES, applyScheme, loadScheme } from '../theme'
import { bundledQuestions, loadAllBundledBanks, newsHorizon } from '../questions/bundled'

const store = useGameStore()
const version = __APP_VERSION__
const contentDate = __CONTENT_DATE__

// The default bank's true size, straight from the bundled pool (the same
// reviewed, in-date set drawQuestions plays). The count covers both languages,
// so opening About fetches the bank the active language does not hold yet; the
// segment stays hidden until both are in and the count is real, never a number
// computed from a partial pool. Never hardcoded: adding or removing questions
// changes this number on the next build.
const bankSize = ref<number | null>(null)
onMounted(async () => {
  try {
    await loadAllBundledBanks()
    bankSize.value = bundledQuestions().length
    store.noteBankChanged()
  } catch (e) {
    console.warn(`About: question counts unavailable: ${(e as Error).message}`)
  }
})

// News horizon (#148): the as_of of the newest shipped news question, per
// language. newsHorizon reads the raw reviewed pool (stale items included),
// so the segment ages when coverage ages instead of freezing at the
// staleness cutoff. Computed over activeLocale so the line re-renders in
// the active language on switch, like every other t() segment; hidden
// entirely for a language with no news questions. bankEpoch is read so the
// line recomputes once the banks it reads have loaded.
const newsHorizonDate = computed(() => {
  void store.bankEpoch
  return newsHorizon(activeLocale.value)
})

// Color scheme picker (issue #23): the value comes from the data-attribute
// the pre-paint script set, so the select always shows the active scheme.
const currentScheme = loadScheme()

function onSchemeChange(e: Event) {
  applyScheme((e.target as HTMLSelectElement).value)
}

// Clear the recency pool so every question counts as unseen again. The
// current game keeps its drawn questions; the next draw starts fresh.
function resetSeen() {
  store.clearSeenQuestions()
}
</script>
<style lang="scss" scoped>
@use '../styles/variables' as *;

.about-panel {
  background-color: var(--c-panel);
  margin-bottom: 2em;
  width: 100%;
}

.version {
  color: var(--c-accent);
  font-size: 0.85em;
  margin-bottom: 1.5em;
}

.links {
  margin-bottom: 1.5em;

  li {
    margin: 0.4em 0;
  }
}

// The reset-seen action is a button styled like the sibling links
.reset-seen {
  background: none;
  border: none;
  padding: 0;
  color: inherit;
  font: inherit;
  cursor: pointer;

  &:hover {
    color: var(--c-accent);
  }
}

// Tap-target pass (issue #86): the About text-link rows measured 17-30px
// tall, under the 44px iOS HIG minimum. Each row becomes a 44px strip; the
// row spacing moves from the li margins into the strip's own padding, and
// the animated underline stays hugging the text instead of the strip edge.
.links {
  li {
    margin: 0;
  }

  a,
  .reset-seen {
    box-sizing: border-box;
    display: inline-block;
    min-height: 44px;
    padding: 0.55em 0.4em;
  }

  a::before {
    bottom: calc(0.55em - 2px);
  }
}

// Colour scheme picker: label in the house style, native select for free
// keyboard/screen-reader behaviour
.schemes {
  margin-bottom: 1.5em;

  .schemes-lead {
    color: var(--c-accent);
    font-size: 0.85em;
    margin-bottom: 0.75em;
  }

  // Tap-target pass (issue #188, residual of #86): the native select measured
  // 37px, the last control under the 44px minimum. It keeps the free native
  // dropdown behaviour but gets the house styling: the btn-accent border every
  // other interactive control carries, the on-surface ink, and a 44px
  // border-box floor so the control lands on the policy line.
  .scheme-select {
    background: var(--c-surface);
    border: 2px solid var(--c-btn-accent);
    border-radius: 9px;
    box-sizing: border-box;
    color: var(--c-on-surface);
    font-family: 'Quicksand', sans-serif;
    font-size: 1em;
    max-width: 280px;
    min-height: 44px;
    padding: 0.5em 0.75em;
    width: 80%;
  }
}

.install {
  margin-bottom: 1.5em;

  p {
    color: var(--c-accent);
    font-size: 0.85em;
  }

  .install-lead {
    margin-bottom: 0.75em;
  }

  .install-steps {
    margin-bottom: 0.75em;

    li {
      margin: 0.4em 0;
    }
  }
}

// How to play (issue #209): the multiplayer-mode help left the start screen
// for this panel. Styled like the sibling .install block so the panel reads
// as one column of accent-tinted reference sections.
.howto {
  margin-bottom: 1.5em;

  p {
    color: var(--c-accent);
    font-size: 0.85em;
  }

  .howto-lead {
    margin-bottom: 0.75em;
  }

  p + p {
    margin-top: 0.4em;
  }
}

.credit {
  color: var(--c-accent);
  font-size: 0.85em;
  margin-bottom: 2em;

  // Tap-target pass (issue #86, residual): the credit link was one of the
  // measured About text-link rows (30px tall) and stayed under the 44px
  // minimum after the .links pass (PR #92 deliberately exempted it as
  // inline prose). At mobile widths it wraps onto its own line anyway, so
  // it gets the same 44px strip; the underline stays hugging the text.
  a {
    box-sizing: border-box;
    display: inline-block;
    min-height: 44px;
    padding: 0.55em 0.4em;
  }

  a::before {
    bottom: calc(0.55em - 2px);
  }
}
</style>
