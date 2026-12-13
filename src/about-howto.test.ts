// Issue #209: the multiplayer-mode help box (Quizmaster / Pass and Play /
// Hide Choices tip) left the start screen for the About panel, which kept
// only the one-line tagline. Pins both sides of the move: About renders the
// three how-to paragraphs under the localized lead in both languages, and
// Intro no longer renders any of them (only the tagline survives there).
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import About from './components/About.vue'
import Intro from './components/Intro.vue'
import { setLocale } from './locales'

enableAutoUnmount(afterEach)

describe('multiplayer-mode help lives in About (issue #209)', () => {
  beforeEach(() => {
    setLocale('en')
    setActivePinia(createPinia())
  })

  it('About renders the three how-to paragraphs in en', () => {
    const wrapper = mount(About)
    const howto = wrapper.find('.howto')
    expect(howto.exists()).toBe(true)
    expect(howto.text()).toContain('How to play')
    expect(howto.text()).toContain('Quizmaster: one phone for the whole group.')
    expect(howto.text()).toContain('Pass and Play: the phone goes around the table')
    expect(howto.text()).toContain('Quizmaster tip: turn on Hide Choices')
  })

  it('About follows the active locale: fr strings on switch', async () => {
    const wrapper = mount(About)
    setLocale('fr')
    await nextTick()
    const howto = wrapper.find('.howto')
    expect(howto.text()).toContain('Comment jouer')
    expect(howto.text()).toContain('Meneur de jeu : un seul téléphone')
    expect(howto.text()).toContain('De main en main : le téléphone passe')
    expect(howto.text()).toContain('Astuce Meneur de jeu : activez Masquer les choix')
  })

  it('the start screen keeps the tagline but none of the mode help', () => {
    const wrapper = mount(Intro)
    const text = wrapper.text()
    expect(text).toContain('Symptoms may include knowledge vertigo.')
    expect(text).not.toContain('Quizmaster: one phone for the whole group.')
    expect(text).not.toContain('Pass and Play: the phone goes around the table')
    expect(text).not.toContain('Quizmaster tip: turn on Hide Choices')
  })
})
