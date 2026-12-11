// Pins the locale layer (BACKLOG.md P2: src/locales/ had no test file):
// t() placeholder substitution, the custom-bank categoryLabel branch, and
// French dictionary spot checks. Only compile-time key parity existed before.
import { beforeEach, describe, expect, it } from 'vitest'
import { activeLocale, categoryLabel, setLocale, t } from './index'
import { setCustomBank } from '../customBank'
import type { Question } from '../questions/schema'

const bankQuestion: Question = {
  id: 'custom-0001',
  lang: 'en',
  category: 'custom',
  difficulty: 1,
  question: 'Sample?',
  correct_answer: 'Yes',
  incorrect_answers: ['No', 'Maybe', 'Never', 'Banana'],
  explanation: 'Because the sample says so.',
  source_url: null,
  as_of: null,
  origin: 'human',
  reviewed: true,
}

describe('locales', () => {
  beforeEach(() => {
    setLocale('en')
    setCustomBank([])
  })

  it('substitutes every {param} placeholder, stringifying numbers', () => {
    expect(t('gameboard.turn', { name: 'Ada' })).toBe("Ada's Turn")
    expect(t('starter.resumeHint', { round: 3, total: 10 })).toBe('Question 3 of 10')
    expect(t('gameover.points', { points: 12 })).toBe('12 pts')
    // A single-letter param in a longer template substitutes cleanly
    expect(t('starter.playerName', { n: 4 })).toBe('Name of player 4')
  })

  it('leaves a placeholder as-is when its param is not supplied', () => {
    expect(t('starter.resumeHint', { total: 10 })).toBe('Question {round} of 10')
    expect(t('gameboard.turn')).toBe("{name}'s Turn")
  })

  it('switches dictionaries on setLocale and back', () => {
    setLocale('fr')
    expect(activeLocale.value).toBe('fr')
    expect(t('questions.next')).toBe('Suivant')
    expect(t('difficulty.3')).toBe('Difficile')
    expect(t('gameboard.turn', { name: 'Léa' })).toBe('Au tour de Léa')
    expect(t('questions.poolReset')).toContain('déjà été vues')

    setLocale('en')
    expect(t('questions.next')).toBe('Next')
  })

  it('labels the custom category with the bank name once a bank is loaded', () => {
    // No bank: plain localized category in both dictionaries
    expect(categoryLabel('custom')).toBe('Custom')
    setLocale('fr')
    expect(categoryLabel('custom')).toBe('Personnalisé')

    // Bank loaded: "Custom: {bank}" / "Personnalisé: {bank}"
    setLocale('en')
    setCustomBank([bankQuestion], 'demo-bank')
    expect(categoryLabel('custom')).toBe('Custom: demo-bank')
    setLocale('fr')
    expect(categoryLabel('custom')).toBe('Personnalisé: demo-bank')
  })

  it('falls back to the raw slug for categories without a key', () => {
    expect(categoryLabel('geography')).toBe('Geography')
    expect(categoryLabel('not-a-category')).toBe('not-a-category')
    setLocale('fr')
    expect(categoryLabel('geography')).toBe('Géographie')
    expect(categoryLabel('not-a-category')).toBe('not-a-category')
  })
})
