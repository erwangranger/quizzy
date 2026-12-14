// Opt-in analytics consent banner (decision 2026-12-14, option B). Mounts the
// real component against the real analytics module: Accept loads gtag,
// Decline keeps it off, and the banner shows only when GA is configured and
// no choice is stored yet.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { setLocale } from './locales'

const KEY = 'quizzy.analytics-consent'

async function freshBanner(env: Record<string, string> = { VITE_GA_MEASUREMENT_ID: 'G-TEST-ID' }) {
  vi.resetModules()
  for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value)
  const { default: ConsentBanner } = await import('./components/ConsentBanner.vue')
  return ConsentBanner
}

function gtagScripts(): number {
  return document.querySelectorAll('script[src*="googletagmanager"]').length
}

describe('ConsentBanner', () => {
  beforeEach(() => {
    window.localStorage.clear()
    setLocale('en')
  })

  afterEach(() => {
    window.localStorage.clear()
    vi.unstubAllEnvs()
    document.querySelectorAll('script[src*="googletagmanager"]').forEach((s) => s.remove())
  })

  it('shows with Accept and Decline when GA is configured and no choice is stored', async () => {
    const ConsentBanner = await freshBanner()
    const wrapper = mount(ConsentBanner)

    expect(wrapper.find('[role="region"]').exists()).toBe(true)
    const buttons = wrapper.findAll('button').map((b) => b.text())
    expect(buttons).toEqual(['Accept', 'Decline'])
    expect(wrapper.text()).toContain('Google Analytics')
  })

  it('Accept stores the choice, loads gtag and hides the banner', async () => {
    const ConsentBanner = await freshBanner()
    const wrapper = mount(ConsentBanner)

    await wrapper.findAll('button')[0].trigger('click')
    await nextTick()

    expect(window.localStorage.getItem(KEY)).toBe('granted')
    expect(gtagScripts()).toBe(1)
    expect(wrapper.find('[role="region"]').exists()).toBe(false)
  })

  it('Decline stores the choice, loads nothing and hides the banner', async () => {
    const ConsentBanner = await freshBanner()
    const wrapper = mount(ConsentBanner)

    await wrapper.findAll('button')[1].trigger('click')
    await nextTick()

    expect(window.localStorage.getItem(KEY)).toBe('denied')
    expect(gtagScripts()).toBe(0)
    expect(wrapper.find('[role="region"]').exists()).toBe(false)
  })

  it('stays hidden when a choice is already stored', async () => {
    window.localStorage.setItem(KEY, 'denied')
    const ConsentBanner = await freshBanner()
    const wrapper = mount(ConsentBanner)

    expect(wrapper.find('[role="region"]').exists()).toBe(false)
  })

  it('stays hidden in a build without a measurement ID', async () => {
    const ConsentBanner = await freshBanner({})
    const wrapper = mount(ConsentBanner)

    expect(wrapper.find('[role="region"]').exists()).toBe(false)
  })

  it('renders the French strings when the locale is French', async () => {
    const ConsentBanner = await freshBanner()
    // Same module instance the freshly imported component just loaded.
    const { setLocale: setFreshLocale } = await import('./locales')
    setFreshLocale('fr')
    const wrapper = mount(ConsentBanner)

    const buttons = wrapper.findAll('button').map((b) => b.text())
    expect(buttons).toEqual(['Accepter', 'Refuser'])
  })
})
