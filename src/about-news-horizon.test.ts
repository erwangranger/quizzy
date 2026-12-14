// The About news horizon segment (#148): the meta line gains a per-language
// "news through {date}" segment between the content date and the question
// count. newsHorizon is mocked here (bundledQuestions stays real through
// importOriginal): both shipped languages always have news questions, so
// the hidden-when-null rendering can only be produced from a controlled
// return value. The real data path (disk max as_of) is pinned in
// questions/bundled.test.ts.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import About from './components/About.vue'
import { setLocale } from './locales'
import type { Lang } from './questions/schema'

const horizonState = vi.hoisted(() => ({ value: '2026-12-11' as string | null }))
vi.mock('./questions/bundled', async (importOriginal) => {
  const orig = await importOriginal<typeof import('./questions/bundled')>()
  return {
    ...orig,
    newsHorizon: (_lang: Lang) => horizonState.value,
  }
})

enableAutoUnmount(afterEach)

describe('About news horizon segment (#148)', () => {
  beforeEach(() => {
    setLocale('en')
    setActivePinia(createPinia())
    horizonState.value = '2026-12-11'
  })

  it('renders the segment in en between the content date and the question count', async () => {
    const wrapper = mount(About)
    // The question count appears once About has loaded both banks.
    await flushPromises()
    const line = wrapper.find('.version').text()
    expect(line).toContain('questions updated')
    expect(line).toContain('news through 2026-12-11')
    expect(line).toMatch(/\d+ questions$/)
    // v… · questions updated … · news through … · N questions: four segments
    expect(line.split('·')).toHaveLength(4)
  })

  it('follows the active locale: fr renders the fr string on switch', async () => {
    const wrapper = mount(About)
    expect(wrapper.find('.version').text()).toContain('news through 2026-12-11')

    setLocale('fr')
    await nextTick()
    const line = wrapper.find('.version').text()
    expect(line).toContain("actualités jusqu'au 2026-12-11")
    expect(line).not.toContain('news through')
    expect(line).toContain('questions mises à jour le')
  })

  it('hides the segment when the language has no news horizon', async () => {
    horizonState.value = null
    const wrapper = mount(About)
    await flushPromises()
    const line = wrapper.find('.version').text()
    expect(line).not.toContain('news through')
    // The rest of the meta line survives intact: version, content date, count
    expect(line).toContain('questions updated')
    expect(line).toMatch(/\d+ questions$/)
    // v… · questions updated … · N questions: three segments, no empty middle
    expect(line.split('·')).toHaveLength(3)
    for (const segment of line.split('·')) {
      expect(segment.trim()).not.toBe('')
    }
  })
})
