import { describe, expect, it } from 'vitest'
import { parseUrlSetup } from './urlSetup'
import { MAX_PLAYERS } from './store/store'

const at = (query: string) => `https://quizzy.test/${query}`

describe('parseUrlSetup', () => {
  it('returns nothing without setup parameters', () => {
    expect(parseUrlSetup(at(''))).toEqual({})
    expect(parseUrlSetup(at('?bank=pour-les-neveux.json'))).toEqual({})
  })

  it('reads a language and a player count together with ?bank=', () => {
    expect(parseUrlSetup(at('?bank=pour-les-neveux.json&lang=fr&players=2'))).toEqual({ lang: 'fr', players: 2 })
  })

  it('accepts en and fr, case-insensitively and trimmed', () => {
    expect(parseUrlSetup(at('?lang=EN'))).toEqual({ lang: 'en' })
    expect(parseUrlSetup(at('?lang=%20fr%20'))).toEqual({ lang: 'fr' })
  })

  it('ignores an unknown language', () => {
    expect(parseUrlSetup(at('?lang=de'))).toEqual({})
    expect(parseUrlSetup(at('?lang='))).toEqual({})
  })

  it('accepts player counts from 1 up to the roster cap', () => {
    expect(parseUrlSetup(at('?players=1'))).toEqual({ players: 1 })
    expect(parseUrlSetup(at(`?players=${MAX_PLAYERS}`))).toEqual({ players: MAX_PLAYERS })
  })

  it.each(['0', `${MAX_PLAYERS + 1}`, '-1', '2.5', '2e0', 'two', '', '99999999999999999999'])(
    'ignores the invalid player count %j',
    (value) => {
      expect(parseUrlSetup(at(`?players=${value}`))).toEqual({})
    },
  )

  it('ignores an invalid href instead of throwing', () => {
    expect(parseUrlSetup('not a url')).toEqual({})
  })
})
