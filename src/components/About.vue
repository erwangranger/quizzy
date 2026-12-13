<template>
  <div id="about-panel" class="about-panel">
    <p class="version">v{{ version }} · {{ t('about.contentUpdated', { date: contentDate }) }} · {{ t('about.questionCount', { n: bankSize }) }}</p>
    <ul class="links">
      <li>
        <a
          href="https://github.com/erwangranger/quizzy"
          target="_blank"
          rel="noopener noreferrer"
          class="link-light"
        >{{ t('about.source') }}</a>
      </li>
      <li>
        <a
          href="https://github.com/erwangranger/quizzy/issues/new"
          target="_blank"
          rel="noopener noreferrer"
          class="link-light"
        >{{ t('about.issues') }}</a>
      </li>
      <li>
        <button type="button" class="link-light reset-seen" @click="resetSeen">{{ t('about.resetSeen') }}</button>
      </li>
    </ul>
    <div class="schemes">
      <p class="schemes-lead">{{ t('about.schemeLead') }}</p>
      <select
        class="scheme-select"
        :value="currentScheme"
        :aria-label="t('about.schemeLead')"
        @change="onSchemeChange"
      >
        <option v-for="s in SCHEMES" :key="s.id" :value="s.id">{{ t(s.labelKey) }}</option>
      </select>
    </div>
    <div class="quizzes" v-if="customQuizzes.length > 0">
      <p class="quizzes-lead">{{ t('about.customQuizzes') }}</p>
      <ul class="quizzes-list">
        <li v-for="quiz in customQuizzes" :key="quiz.file">
          <a :href="quizHref(quiz.file)" class="link-light">{{ bankCountLabel(quiz.name, quiz.file) }}</a>
        </li>
      </ul>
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
    <p class="credit">
      {{ t('about.creditLead') }}
      <a
        href="https://github.com/Splode/open-trivia-app"
        target="_blank"
        rel="noopener noreferrer"
        class="link-light"
      >{{ t('about.creditName') }}</a>
    </p>
  </div>
</template>

<script setup lang="ts">
declare const __APP_VERSION__: string
declare const __CONTENT_DATE__: string

import { t } from '../locales'
import { useGameStore } from '../store/store'
import { SCHEMES, applyScheme, loadScheme } from '../theme'
import { customQuizzes } from '../shippedBanks'
import { bankCountLabel, loadBankCounts } from '../bankCounts'
import { bundledQuestions } from '../questions/bundled'

const store = useGameStore()
const version = __APP_VERSION__
const contentDate = __CONTENT_DATE__

// The default bank's true size, straight from the bundled pool (the same
// reviewed, in-date set drawQuestions plays) at render time. Never hardcoded:
// adding or removing questions changes this number on the next build.
const bankSize = bundledQuestions().length

// Launcher-bank counts share the Starter's cache; whichever surface mounts
// first fetches the bank files once and both display the same numbers.
void loadBankCounts()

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

// Pre-loaded custom quizzes: the shared shipped-bank list (src/shippedBanks.ts,
// also rendered as one-click chips on the Starter). The link re-enters the
// app with a relative ?bank= parameter (works on Pages subpath, in dev and
// inside a Capacitor WebView alike).

function quizHref(file: string): string {
  return new URL(`?bank=${file}`, window.location.href).href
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
.links,
.quizzes-list {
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

  .scheme-select {
    background: var(--c-surface);
    border: 2px solid var(--c-surface);
    border-radius: 9px;
    color: var(--c-on-surface);
    font-family: 'Quicksand', sans-serif;
    font-size: 1em;
    max-width: 280px;
    padding: 0.5em 0.75em;
    width: 80%;
  }
}

// Pre-loaded custom quizzes: same rhythm as the install block
.quizzes {
  margin-bottom: 1.5em;

  .quizzes-lead {
    color: var(--c-accent);
    font-size: 0.85em;
    margin-bottom: 0.75em;
  }

  .quizzes-list li {
    margin: 0.4em 0;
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

.credit {
  color: var(--c-accent);
  font-size: 0.85em;
  margin-bottom: 2em;
}
</style>
