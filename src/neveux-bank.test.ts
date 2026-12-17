// The shipped "Pour les neveux" bank: it must load through the same normalizer
// a player's ?bank= would hit (no dropped items), launch under its display
// name, and preset French with the custom category.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { loadCustomBankText, presetSetup } from './customBank'
import { customQuizzes } from './shippedBanks'

const text = readFileSync('public/pour-les-neveux.json', 'utf8')

describe('Pour les neveux custom bank', () => {
  it('is launched under its display name', () => {
    expect(customQuizzes).toContainEqual({ name: 'Pour les neveux', file: 'pour-les-neveux.json' })
  })

  it('loads all 25 questions with no dropped items', async () => {
    const result = await loadCustomBankText(text, 'pour-les-neveux.json')
    expect(result.errors).toEqual([])
    expect(result.questions).toHaveLength(25)
    expect(result.name).toBe('pour-les-neveux')
    for (const q of result.questions) {
      expect(q.lang).toBe('fr')
      expect(q.incorrect_answers).toHaveLength(4)
      expect(q.source_url).toMatch(/^https:\/\//)
    }
  })

  it('presets French, the custom category and 10 questions', async () => {
    const result = await loadCustomBankText(text, 'pour-les-neveux.json')
    expect(presetSetup(result.questions)).toEqual({ lang: 'fr', categories: ['custom'], count: 10 })
  })
})
