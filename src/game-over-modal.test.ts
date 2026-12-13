// F5 (0398a05 UX review): the game-over modal had no focus trap and no
// Escape handler. Tab could walk out of the dialog (the old comment even
// claimed "Tab cycles through the modal's buttons" without implementing it)
// and Escape did nothing. The dialog now traps Tab/Shift+Tab at its
// focusable ends, and Escape dismisses back to the Starter through the same
// store transition as the board's Main Menu button (Questions.vue toMenu):
// resetGame + newGame. It is a dismiss, never New Game / Rematch.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import App from './App.vue'
import GameOverModal from './components/GameOverModal.vue'
import { analytics } from './analytics'
import { t } from './locales'
import { NIGHT_KEY, recordGame } from './night'
import { useGameStore } from './store/store'

// jsdom localStorage mock (same pattern as app-game-over.test.ts): the store
// reads saved player names and writes the saved game through it.
const storage = new Map<string, string>()
Object.defineProperty(window, 'localStorage', {
  configurable: true,
  value: {
    getItem: (key: string) => (storage.has(key) ? storage.get(key) : null),
    setItem: (key: string, value: string) => void storage.set(key, value),
    removeItem: (key: string) => void storage.delete(key),
    clear: () => void storage.clear(),
  },
})

// Unmount every wrapper after each test: pending <transition> hooks from a
// left-over App can re-render against a later test's fresh pinia store.
enableAutoUnmount(afterEach)
afterEach(() => {
  vi.restoreAllMocks()
})

// Press a key on an element (keydown, bubbling, cancelable) and return the
// event, so tests can assert defaultPrevented: the trap calls
// preventDefault when it wraps focus and must NOT when the move is the
// browser's to make (mid-cycle Tab between two buttons).
function pressKey(element: Element, key: 'Tab' | 'Escape', shiftKey = false): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true })
  element.dispatchEvent(event)
  return event
}

// A finished game: one drawn question and the store flagged game over, the
// state a real last-round next()/skipRound() leaves behind (the modal only
// renders from it).
async function gameOverStore(players: number) {
  const store = useGameStore()
  store.setSetup({ count: 1, players })
  await store.startGame()
  store.isGameOver = true
  return store
}

describe('game-over modal focus trap', () => {
  beforeEach(() => {
    storage.clear()
    setActivePinia(createPinia())
  })

  it('keeps the dialog contract on mount: role, aria-modal, tabindex, initial focus', async () => {
    await gameOverStore(1)
    const wrapper = mount(GameOverModal, { attachTo: document.body })
    const dialog = wrapper.find<HTMLElement>('[role="dialog"]')
    expect(dialog.exists()).toBe(true)
    expect(dialog.attributes('aria-modal')).toBe('true')
    expect(dialog.attributes('tabindex')).toBe('-1')
    // Focus starts inside the dialog, not on a button or the background
    expect(document.activeElement).toBe(dialog.element)
  })

  it('multiplayer: Tab from the last focusable wraps to the first, Shift+Tab from the first to the last', async () => {
    await gameOverStore(2)
    const wrapper = mount(GameOverModal, { attachTo: document.body })
    const buttons = wrapper.find('[role="dialog"]').findAll<HTMLElement>('button')
    expect(buttons).toHaveLength(2)

    // Tab on the last button (Rematch) wraps to the first (New Game)
    buttons[1].element.focus()
    const forward = pressKey(buttons[1].element, 'Tab')
    expect(forward.defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(buttons[0].element)

    // Shift+Tab on the first button wraps to the last
    buttons[0].element.focus()
    const backward = pressKey(buttons[0].element, 'Tab', true)
    expect(backward.defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(buttons[1].element)
  })

  it('multiplayer: mid-cycle Tab and Shift+Tab are left to the browser', async () => {
    await gameOverStore(2)
    const wrapper = mount(GameOverModal, { attachTo: document.body })
    const buttons = wrapper.find('[role="dialog"]').findAll<HTMLElement>('button')

    // Tab on the first of two buttons heads to the second: the trap must
    // not hijack it (jsdom cannot traverse, so non-interference is pinned
    // through defaultPrevented)
    buttons[0].element.focus()
    const forward = pressKey(buttons[0].element, 'Tab')
    expect(forward.defaultPrevented).toBe(false)

    // Shift+Tab on the last button heads back to the first: same rule
    buttons[1].element.focus()
    const backward = pressKey(buttons[1].element, 'Tab', true)
    expect(backward.defaultPrevented).toBe(false)
  })

  it('solo: the single focusable wraps to itself in both directions', async () => {
    await gameOverStore(1)
    const wrapper = mount(GameOverModal, { attachTo: document.body })
    const buttons = wrapper.find('[role="dialog"]').findAll<HTMLElement>('button')
    expect(buttons).toHaveLength(1)

    const forward = pressKey(buttons[0].element, 'Tab')
    expect(forward.defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(buttons[0].element)

    const backward = pressKey(buttons[0].element, 'Tab', true)
    expect(backward.defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(buttons[0].element)
  })

  it('a keyboard walk never lands outside the open dialog', async () => {
    await gameOverStore(2)
    const wrapper = mount(GameOverModal, { attachTo: document.body })
    const dialog = wrapper.find<HTMLElement>('[role="dialog"]')
    const buttons = dialog.findAll<HTMLElement>('button')
    // onMounted parks focus on the dialog itself
    expect(document.activeElement).toBe(dialog.element)

    // Every boundary press wraps back inside: from the dialog root and from
    // both buttons, in both directions.
    const walk: HTMLElement[] = [
      dialog.element,
      dialog.element,
      buttons[0].element,
      buttons[0].element,
      buttons[1].element,
      buttons[1].element,
    ]
    const shifts = [false, true, false, true, false, true]
    for (let i = 0; i < walk.length; i++) {
      walk[i].focus()
      pressKey(walk[i], 'Tab', shifts[i])
      expect(dialog.element.contains(document.activeElement)).toBe(true)
    }
  })
})

// Host pack: the quizmaster tie-break. The modal renders one extra block when
// the store drew a tie-break question (rank 1 shared in quizmaster mode); the
// host reads it aloud, Reveal shows the answer, and the host calls the
// winner. Scores and the shared rank stay untouched.
describe('game-over modal tie-break', () => {
  beforeEach(() => {
    storage.clear()
    setActivePinia(createPinia())
  })

  it('renders the tie-break block for a shared rank 1 with reveal handling', async () => {
    const store = await gameOverStore(2)
    // A tied quizmaster game-over with a drawn tie-break question.
    store.mode = 'quizmaster'
    store.tieBreak = {
      ...store.questions[0],
      id: 'tb-modal',
      question: 'Who wins the hosted tie-break?',
    }
    const wrapper = mount(GameOverModal, { attachTo: document.body })
    const section = wrapper.find('.tiebreak')
    expect(section.exists()).toBe(true)
    expect(section.text()).toContain('Tie-break!')
    expect(section.text()).toContain('Who wins the hosted tie-break?')
    // Both 0-point teams are named as tied on 0 points (ranking order).
    expect(section.text()).toContain('Player 1, Player 2')
    expect(section.text()).toContain('are tied on 0 points')
    // Before the reveal the answer stays hidden; the Reveal button joins the
    // focus trap's reachable set (generic selector, no opt-in needed).
    expect(section.text()).not.toContain(store.tieBreak.correct_answer)
    const dialogButtons = wrapper.find('[role="dialog"]').findAll('button')
    expect(dialogButtons).toHaveLength(3)
    await dialogButtons[0].trigger('click')
    // After the reveal the button is gone and the correct answer shows.
    const revealed = wrapper.find('.tiebreak')
    expect(revealed.text()).toContain(store.tieBreak.correct_answer)
    expect(wrapper.find('[role="dialog"]').findAll('button')).toHaveLength(2)
  })

  it('keeps the plain ranking for pass-and-play ties (no tie-break block)', async () => {
    // gameOverStore(2) leaves the 2-player default (pass-and-play) and a
    // 0-0 shared rank 1: the display must stay exactly as on main.
    await gameOverStore(2)
    const wrapper = mount(GameOverModal, { attachTo: document.body })
    expect(wrapper.find('.tiebreak').exists()).toBe(false)
  })
})

describe('game-over modal Escape', () => {
  beforeEach(() => {
    storage.clear()
    setActivePinia(createPinia())
  })

  it('dismisses to the Starter with the Main Menu store transition', async () => {
    const store = await gameOverStore(2)
    store.aboutShow = true // as if the About menu was open over the game
    const wrapper = mount(GameOverModal, { attachTo: document.body })
    const buttons = wrapper.find('[role="dialog"]').findAll<HTMLElement>('button')
    buttons[0].element.focus()
    pressKey(buttons[0].element, 'Escape')
    await flushPromises()

    // The store transition of Questions.vue toMenu(): resetGame + newGame,
    // About closed. This is the view state the Main Menu button produces.
    expect(store.isGameOver).toBe(false)
    expect(store.currentView).toBe('app-intro')
    expect(store.questions).toHaveLength(0)
    expect(store.isPaused).toBe(false)
    expect(store.poolReset).toBe(false)
    expect(store.aboutShow).toBe(false)
    // Scores cleared, roster kept (Main Menu keeps the play-mode setup)
    expect(store.players).toHaveLength(store.setup.players)
    expect(
      store.players.every((p) => p.score.history.length === 0 && p.score.total === 0),
    ).toBe(true)
  })

  it('is a dismiss, not New Game / Rematch: no fresh game is drawn', async () => {
    const store = await gameOverStore(1)
    const wrapper = mount(GameOverModal, { attachTo: document.body })
    const dialog = wrapper.find<HTMLElement>('[role="dialog"]')
    dialog.element.focus()
    pressKey(dialog.element, 'Escape')
    await flushPromises()

    // Rematch/New Game would draw a fresh set and land on the board
    // (startGame); Escape leaves the finished game for the Starter instead.
    expect(store.currentView).toBe('app-intro')
    expect(store.questions).toHaveLength(0)
    expect(store.isGameOver).toBe(false)
  })

  it('is idempotent: a second Escape before unmount cannot re-run the transition', async () => {
    const store = await gameOverStore(1)
    const actions: string[] = []
    store.$onAction(({ name }) => actions.push(name))
    const wrapper = mount(GameOverModal, { attachTo: document.body })
    const dialog = wrapper.find<HTMLElement>('[role="dialog"]')
    dialog.element.focus()
    pressKey(dialog.element, 'Escape')
    pressKey(dialog.element, 'Escape') // key repeat / unmount race
    await flushPromises()

    expect(actions.filter((name) => name === 'resetGame')).toHaveLength(1)
    expect(actions.filter((name) => name === 'newGame')).toHaveLength(1)
    expect(store.currentView).toBe('app-intro')
  })
})

describe('game-over modal Escape (App integration)', () => {
  beforeEach(() => {
    storage.clear()
    setActivePinia(createPinia())
  })

  it('Escape closes the modal and lands on the Starter without duplicate game-over events', async () => {
    const pageViewSpy = vi.spyOn(analytics, 'pageView')
    const gameStartSpy = vi.spyOn(analytics, 'gameStart')
    const answeredSpy = vi.spyOn(analytics, 'questionAnswered')

    const store = useGameStore()
    store.setSetup({ count: 1 })
    await store.startGame()
    const wrapper = mount(App)
    await flushPromises()

    // Play the single round to the end: solo answer, then Next
    store.answer(store.questions[0].choices.find((c) => c.answer)!)
    await flushPromises()
    const next = wrapper.findAll('button').find((b) => b.text() === t('questions.next'))
    expect(next).toBeDefined()
    await next!.trigger('click')
    await flushPromises()

    expect(store.isGameOver).toBe(true)
    // Entering the game-over screen reported exactly one game-over page_view
    expect(pageViewSpy.mock.calls.filter((call) => call[0] === 'game-over')).toHaveLength(1)

    const dialog = wrapper.find<HTMLElement>('[role="dialog"]')
    expect(dialog.exists()).toBe(true)
    dialog.element.focus()
    pressKey(dialog.element, 'Escape')
    await flushPromises()

    // Modal gone, Starter on screen
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
    expect(store.currentView).toBe('app-intro')
    expect(store.isGameOver).toBe(false)

    // No duplicate game-over page_view, exactly one intro page_view (the
    // transition the Main Menu button triggers), no game_start (Escape is
    // not New Game / Rematch) and no re-score of the finished round.
    expect(pageViewSpy.mock.calls.filter((call) => call[0] === 'game-over')).toHaveLength(1)
    expect(pageViewSpy.mock.calls.filter((call) => call[0] === 'app-intro')).toHaveLength(1)
    expect(pageViewSpy.mock.calls).toHaveLength(2)
    expect(gameStartSpy).toHaveBeenCalledTimes(1)
    expect(answeredSpy).toHaveBeenCalledTimes(1)
  })
})

describe('game-over modal night standings', () => {
  beforeEach(() => {
    storage.clear()
    setActivePinia(createPinia())
  })

  // A finished two-player game whose night went through the real game-over
  // path (recordNight fires in next()). Player 1 answers correctly, Player 2
  // wrongly, so totals are deterministic. `games` replays the rematch flow.
  async function multiplayerNightOver(games = 1) {
    const store = useGameStore()
    store.setSetup({ count: 1, players: 2 })
    await store.startGame()
    for (let g = 0; g < games; g++) {
      store.answer(store.questions[0].choices.find((c) => c.answer)!)
      store.answer(store.questions[0].choices.find((c) => !c.answer)!)
      store.next()
      if (g < games - 1) {
        store.resetGame()
        await store.startGame()
      }
    }
    return store
  }

  it('shows the running night standings and the End Night action', async () => {
    await multiplayerNightOver()
    const wrapper = mount(GameOverModal, { attachTo: document.body })
    const night = wrapper.find('.night')
    expect(night.exists()).toBe(true)
    expect(night.text()).toContain(t('gameover.night.standings'))
    // Both teams with their night totals, leader first
    expect(night.text()).toContain('Player 1')
    expect(night.text()).toContain('Player 2')
    expect(night.text()).toContain(t('gameover.points', { points: 1 }))
    expect(night.text()).toContain(t('gameover.points', { points: 0 }))
    // One finished game: singular wording
    expect(night.text()).toContain(t('gameover.night.afterOne'))
    const buttons = night.findAll('button')
    expect(buttons).toHaveLength(1)
    expect(buttons[0].text()).toBe(t('gameover.night.end'))
  })

  it('plural wording after several games', async () => {
    await multiplayerNightOver(2)
    const wrapper = mount(GameOverModal, { attachTo: document.body })
    expect(wrapper.find('.night').text()).toContain(t('gameover.night.after', { games: 2 }))
  })

  it('no night, no standings block (direct game-over fixture)', async () => {
    await gameOverStore(2)
    const wrapper = mount(GameOverModal, { attachTo: document.body })
    expect(wrapper.find('.night').exists()).toBe(false)
  })

  it('End Night crowns the leader and clears the session', async () => {
    const store = await multiplayerNightOver()
    const wrapper = mount(GameOverModal, { attachTo: document.body })
    await wrapper.find('.night').find('button').trigger('click')
    await flushPromises()

    expect(storage.has(NIGHT_KEY)).toBe(false)
    expect(store.night).toBeNull()
    expect(store.nightEnded).not.toBeNull()
    // Crowning replaces the live standings: champion line, final rows, and
    // no End Night button left to press twice.
    const night = wrapper.find('.night')
    expect(night.text()).toContain('🏆')
    expect(night.text()).toContain(t('gameover.night.champion', { names: 'Player 1' }))
    expect(night.text()).toContain(t('gameover.points', { points: 1 }))
    expect(night.findAll('button')).toHaveLength(0)
  })

  it('a tied night crowns every leader', async () => {
    // Nights render for multiplayer game-overs only: a 2-player fixture (a
    // solo store would render no night block at all).
    const store = await gameOverStore(2)
    store.night = recordGame([
      { name: 'Anna', total: 3 },
      { name: 'Bob', total: 3 },
    ])
    const wrapper = mount(GameOverModal, { attachTo: document.body })
    await wrapper.find('.night').find('button').trigger('click')
    await flushPromises()

    expect(wrapper.find('.night').text()).toContain(
      t('gameover.night.champion', { names: 'Anna & Bob' }),
    )
  })

  it('modal New Game discards the night without crowning', async () => {
    const store = await multiplayerNightOver()
    const wrapper = mount(GameOverModal, { attachTo: document.body })
    const newGame = wrapper
      .findAll('button')
      .find((b) => b.text() === t('gameover.newGame'))
    expect(newGame).toBeDefined()
    await newGame!.trigger('click')
    await flushPromises()

    expect(storage.has(NIGHT_KEY)).toBe(false)
    expect(store.night).toBeNull()
    expect(store.nightEnded).toBeNull()
    expect(store.currentView).toBe('app-intro')
  })

  it('Escape-dismiss keeps the night: a dismiss never destroys standings', async () => {
    const store = await multiplayerNightOver()
    const wrapper = mount(GameOverModal, { attachTo: document.body })
    const dialog = wrapper.find<HTMLElement>('[role="dialog"]')
    dialog.element.focus()
    pressKey(dialog.element, 'Escape')
    await flushPromises()

    expect(store.currentView).toBe('app-intro')
    expect(storage.has(NIGHT_KEY)).toBe(true)
  })

  // Solo game-overs go through the real next() path here, not the direct
  // isGameOver fixture: recordNight only fires on the real path, which is
  // how the solo defect (t_bbbb376b) shipped. Nights are a multiplayer
  // thing: no block, no End Night, and New Game is the only button (no
  // Rematch in solo).
  async function soloRealOver() {
    const store = useGameStore()
    store.setSetup({ count: 1, players: 1 })
    await store.startGame()
    store.answer(store.questions[0].choices.find((c) => c.answer)!)
    store.next()
    return store
  }

  it('solo game-over (real next() path) renders no night block or End Night', async () => {
    await soloRealOver()
    const wrapper = mount(GameOverModal, { attachTo: document.body })
    expect(wrapper.find('.night').exists()).toBe(false)
    expect(wrapper.text()).not.toContain(t('gameover.night.standings'))
    expect(wrapper.text()).not.toContain(t('gameover.night.end'))
    expect(wrapper.findAll('button').map((b) => b.text())).toEqual([t('gameover.newGame')])
  })

  it('solo game-over hides the night block even with a live session in state', async () => {
    const store = await soloRealOver()
    // A leftover multiplayer night must not surface in solo: the guard is
    // on the render, not only on the recording.
    store.night = recordGame([
      { name: 'Player 1', total: 2 },
      { name: 'Player 2', total: 1 },
    ])
    const wrapper = mount(GameOverModal, { attachTo: document.body })
    expect(wrapper.find('.night').exists()).toBe(false)
    expect(wrapper.findAll('button').map((b) => b.text())).toEqual([t('gameover.newGame')])
  })
})
