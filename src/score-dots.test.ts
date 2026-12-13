// Host pack: the quizmaster roster grew to 8 teams, so the ScoreDots strip
// now labels every multi-player row with the player name. Eight anonymous
// dot rows cannot be mapped to teams on a 390px phone screen; the marks
// pills and the tally already carry names, and this strip must too.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import ScoreDots from './components/ScoreDots.vue'
import { setCustomBank } from './customBank'
import { setLocale } from './locales'
import { useGameStore } from './store/store'

// Leftover wrappers keep re-rendering asynchronously from pending
// <transition> hooks and can hit a later test's fresh pinia store.
enableAutoUnmount(afterEach)

describe('ScoreDots', () => {
  beforeEach(() => {
    setLocale('en')
    setCustomBank([])
    setActivePinia(createPinia())
  })

  it('labels every row with the player name at the 8-team roster cap', () => {
    const store = useGameStore()
    store.setSetup({ players: 8 })
    const wrapper = mount(ScoreDots)
    const rows = wrapper.findAll('.droplet-container')
    expect(rows).toHaveLength(8)
    expect(wrapper.findAll('.who').map((node) => node.text())).toEqual([
      'Player 1',
      'Player 2',
      'Player 3',
      'Player 4',
      'Player 5',
      'Player 6',
      'Player 7',
      'Player 8',
    ])
  })

  it('solo keeps no row label: one row, nothing to tell apart', () => {
    const store = useGameStore()
    store.setSetup({ players: 1 })
    const wrapper = mount(ScoreDots)
    expect(wrapper.findAll('.droplet-container')).toHaveLength(1)
    expect(wrapper.findAll('.who')).toHaveLength(0)
  })

  it('renders one dot slot per played round for every player', () => {
    const store = useGameStore()
    store.setSetup({ players: 3 })
    store.players[0].score.history.push(
      { correct: true, incorrect: false },
      { correct: false, incorrect: true },
    )
    store.players[1].score.history.push({ correct: true, incorrect: false })
    const wrapper = mount(ScoreDots)
    // answeredTotal is the longest history (2): every row carries 2 slots so
    // the rows stay aligned, and the recorded results color their slots.
    expect(wrapper.findAll('.droplet')).toHaveLength(6)
    expect(wrapper.findAll('.droplet.correct')).toHaveLength(2)
    expect(wrapper.findAll('.droplet.incorrect')).toHaveLength(1)
  })
})
