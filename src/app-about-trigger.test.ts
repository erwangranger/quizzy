// F4 (0398a05 UX review): the About/menu trigger becomes a real button. It is
// the only path to the colour-scheme picker and the PWA install steps, so the
// semantics are asserted here: native <button type="button"> (Tab order and
// Enter/Space activation are the platform contract of that element; jsdom
// 26 does not synthesize the keydown-activated click, the live-browser pass
// in the QA battery exercises it), a localized accessible name via aria-label
// (never the icon ligature text, kept out of the a11y tree with
// aria-hidden), aria-expanded bound to store.aboutShow, and aria-controls
// resolving to the About panel root id while the panel is open.
// The close direction is driven through the store ref, not a second click:
// closing tears the panel down inside an <transition> leave, the jsdom race
// app-mount.test.ts documents for the UpdatePrompt banner.
import { beforeEach, describe, expect, it, afterEach } from 'vitest'
import { flushPromises, mount, enableAutoUnmount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import App from './App.vue'
import { setLocale, t } from './locales'
import { useGameStore } from './store/store'

enableAutoUnmount(afterEach)

describe('About trigger (F4 a11y fix)', () => {
  beforeEach(() => {
    setLocale('en')
    setActivePinia(createPinia())
  })

  it('renders a native button with a localized accessible name, not the ligature', () => {
    const wrapper = mount(App)
    const trigger = wrapper.find('.about-button')

    expect(trigger.element.tagName).toBe('BUTTON')
    expect(trigger.attributes('type')).toBe('button')
    expect(trigger.attributes('aria-label')).toBe(t('about.menu'))
    // The name comes from the locale key, never from the icon glyphs
    expect(trigger.text()).not.toBe(trigger.attributes('aria-label'))
    expect(trigger.text()).not.toBe('')
    // Both icon states are decorative: the ligature text stays out of the a11y tree
    for (const icon of trigger.findAll('i')) {
      expect(icon.attributes('aria-hidden')).toBe('true')
    }
  })

  it('flips aria-expanded with the store and aria-controls resolves to the open panel', async () => {
    const store = useGameStore()
    const wrapper = mount(App)
    let trigger = wrapper.find('.about-button')

    expect(trigger.attributes('aria-expanded')).toBe('false')
    expect(wrapper.find('#about-panel').exists()).toBe(false)

    await trigger.trigger('click')
    await flushPromises()

    expect(store.aboutShow).toBe(true)
    trigger = wrapper.find('.about-button')
    expect(trigger.attributes('aria-expanded')).toBe('true')
    expect(trigger.attributes('aria-controls')).toBe('about-panel')
    // The panel root carries the id the attribute points at
    expect(wrapper.find('#about-panel').exists()).toBe(true)
  })

  it('expands and collapses through the store with aria-expanded tracking both ways', async () => {
    const store = useGameStore()
    const wrapper = mount(App)

    store.aboutToggle()
    await flushPromises()
    expect(wrapper.find('.about-button').attributes('aria-expanded')).toBe('true')

    // Close through the store ref: the leave-transition teardown is the
    // jsdom race this file's header documents.
    store.aboutToggle()
    await flushPromises()

    expect(store.aboutShow).toBe(false)
    expect(wrapper.find('.about-button').attributes('aria-expanded')).toBe('false')
    expect(wrapper.find('#about-panel').exists()).toBe(false)
  })

  it('keeps the localized label in fr', () => {
    setLocale('fr')
    const wrapper = mount(App)
    const trigger = wrapper.find('.about-button')

    expect(trigger.attributes('aria-label')).toBe(t('about.menu'))
    expect(trigger.attributes('aria-label')).not.toBe('')
  })
})
