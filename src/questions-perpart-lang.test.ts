// Per-part lang attribute on drawn question text (WCAG 3.1.2 Language of
// Parts, a11y-gate follow-up on PR #107): the question text, the reveal
// answer and the reveal explanation render with a lang attribute taken from
// the drawn question's own lang field, so a screen reader switches
// pronunciation when the page language and the question language differ
// (persisted locale restored over a custom-bank preset after a manual
// switch, or a mixed-language bank). UI chrome around the bank text already
// matches the page language by construction and stays unmarked; here the
// page language is simulated by documentElement.lang + setLocale, since the
// html-lang sync wiring lives in main.ts, which tests cannot import.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import Questions from './components/Questions.vue'
import { useGameStore, type GameQuestion } from './store/store'
import { setLocale } from './locales'

enableAutoUnmount(afterEach)

function makeQuestion(lang: 'en' | 'fr', id: string): GameQuestion {
  const question = lang === 'en' ? 'What is the capital of France?' : 'Quelle est la capitale de la France ?'
  const explanation = lang === 'en' ? 'Paris has been the capital since 987 CE.' : 'Paris est la capitale depuis 987.'
  return {
    id,
    lang,
    category: 'custom',
    difficulty: 2,
    question,
    correct_answer: 'Paris',
    incorrect_answers: ['Lyon', 'Marseille', 'Nice', 'Toulouse'],
    explanation,
    source_url: null,
    as_of: null,
    origin: 'human',
    reviewed: true,
    choices: (['Paris', 'Lyon', 'Marseille', 'Nice'] as const).map((text, i) => ({
      text,
      answer: i === 0,
      letter: (['A', 'B', 'C', 'D'] as const)[i],
      classes: { correct: false, incorrect: false },
    })),
  }
}

const enQuestion = makeQuestion('en', 'bank-0001')
const frQuestion = makeQuestion('fr', 'bank-0002')

describe('per-part lang on drawn question text (WCAG 3.1.2)', () => {
  let pageLang: string

  beforeEach(() => {
    setActivePinia(createPinia())
    pageLang = document.documentElement.lang
  })

  afterEach(() => {
    // Restore the page language and locale so nothing leaks into other tests
    document.documentElement.lang = pageLang
    setLocale('en')
  })

  function seedStore(...questions: GameQuestion[]) {
    const store = useGameStore()
    store.setup.lang = 'en'
    store.setup.players = 1
    store.questions = questions
    store.round = 0
    return store
  }

  it('exposes lang="en" on the question text while the page language is fr', () => {
    setLocale('fr')
    document.documentElement.lang = 'fr'
    seedStore(enQuestion)
    const wrapper = mount(Questions)

    const h2 = wrapper.find('h2')
    expect(h2.attributes('lang')).toBe('en')
    expect(h2.text()).toBe('What is the capital of France?')
  })

  it('exposes lang="fr" on the question text while the page language is en', () => {
    seedStore(frQuestion)
    const wrapper = mount(Questions)

    expect(wrapper.find('h2').attributes('lang')).toBe('fr')
    expect(wrapper.find('h2').text()).toBe('Quelle est la capitale de la France ?')
  })

  it('marks every answer choice text with the question lang while the page language differs', () => {
    setLocale('fr')
    document.documentElement.lang = 'fr'
    seedStore(enQuestion)
    const wrapper = mount(Questions)

    const spans = wrapper.findAll('.choice-text')
    expect(spans).toHaveLength(4)
    for (const span of spans) expect(span.attributes('lang')).toBe('en')
    // Letter tags stay unmarked: they are not answer text
    for (const letter of wrapper.findAll('.letter')) expect(letter.attributes('lang')).toBeUndefined()
  })

  it('marks the reveal answer and explanation with the question lang (en question, fr page)', async () => {
    setLocale('fr')
    document.documentElement.lang = 'fr'
    const store = seedStore(enQuestion)
    store.revealAnswer()
    const wrapper = mount(Questions)

    expect(wrapper.find('.reveal-answer strong').attributes('lang')).toBe('en')
    expect(wrapper.find('.reveal-answer strong').text()).toContain('Paris')
    expect(wrapper.find('.reveal-explanation').attributes('lang')).toBe('en')
    expect(wrapper.find('.reveal-explanation').text()).toBe('Paris has been the capital since 987 CE.')
  })

  it('marks the reveal answer and explanation with the question lang (fr question, en page)', () => {
    const store = seedStore(frQuestion)
    store.revealAnswer()
    const wrapper = mount(Questions)

    expect(wrapper.find('.reveal-answer strong').attributes('lang')).toBe('fr')
    expect(wrapper.find('.reveal-explanation').attributes('lang')).toBe('fr')
  })

  it('keeps matching-lang questions working (shipped-bank case)', () => {
    const store = seedStore(enQuestion)
    store.revealAnswer()
    const wrapper = mount(Questions)

    // Attribute may still be set when it matches the page language; the text
    // and the surrounding chrome must render exactly as before
    expect(wrapper.find('h2').attributes('lang')).toBe('en')
    expect(wrapper.find('h2').text()).toBe('What is the capital of France?')
    expect(wrapper.find('.reveal-answer strong').attributes('lang')).toBe('en')
    expect(wrapper.find('.reveal-explanation').attributes('lang')).toBe('en')
    // Chrome stays unmarked: category header and difficulty chip carry no lang
    expect(wrapper.find('.category-label').attributes('lang')).toBeUndefined()
    expect(wrapper.find('.difficulty').attributes('lang')).toBeUndefined()
  })

  it('tracks the drawn question lang across rounds in a mixed-language bank', async () => {
    const store = seedStore(enQuestion, frQuestion)
    store.setup.count = 2
    store.revealAnswer()
    const wrapper = mount(Questions)
    expect(wrapper.find('h2').attributes('lang')).toBe('en')

    // Advance like the Next button does: scores the round and moves on
    await wrapper.find('.foot-actions .primary').trigger('click')
    expect(store.round).toBe(1)
    expect(wrapper.find('h2').attributes('lang')).toBe('fr')
    expect(wrapper.find('h2').text()).toBe('Quelle est la capitale de la France ?')
  })
})
