import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  clearNightStorage,
  getActiveNight,
  isStaleNight,
  NIGHT_KEY,
  NIGHT_STALE_MS,
  nightChampions,
  nightTotals,
  peekNight,
  recordGame,
  type NightSession,
} from './night'

// jsdom localStorage mock (same pattern as store.test.ts): deterministic
// reads and writes, no --localstorage-file dependency.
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

beforeEach(() => {
  storage.clear()
})

afterEach(() => {
  vi.restoreAllMocks()
})

// A stored night as of `ageMs` ago, as a previous visit would have left it.
function seedNight(ageMs: number, entries: { name: string; games: number[] }[]): NightSession {
  const now = Date.now()
  const night: NightSession = {
    version: 1,
    startedAt: now - ageMs,
    lastGameAt: now - ageMs,
    games: entries[0]?.games.length ?? 0,
    entries,
  }
  storage.set(NIGHT_KEY, JSON.stringify(night))
  return night
}

describe('recordGame', () => {
  it('seeds a fresh night from the first game', () => {
    const night = recordGame([
      { name: 'Red', total: 5 },
      { name: 'Blue', total: 2 },
    ])
    expect(night.games).toBe(1)
    expect(night.entries).toEqual([
      { name: 'Red', games: [5] },
      { name: 'Blue', games: [2] },
    ])
    expect(night.startedAt).toBe(night.lastGameAt)
    // The session is durable: same object back from storage.
    expect(peekNight()).toEqual(night)
  })

  it('folds the next game into the night by entry index, keeping startedAt', () => {
    const first = recordGame([
      { name: 'Red', total: 5 },
      { name: 'Blue', total: 2 },
    ])
    const second = recordGame([
      { name: 'Red', total: 1 },
      { name: 'Blue', total: 4 },
    ])
    expect(second.games).toBe(2)
    expect(second.startedAt).toBe(first.startedAt)
    expect(second.startedAt).toBeLessThanOrEqual(second.lastGameAt)
    expect(second.entries).toEqual([
      { name: 'Red', games: [5, 1] },
      { name: 'Blue', games: [2, 4] },
    ])
    expect(peekNight()).toEqual(second)
  })

  it('keys by entry index: same-name teams never collide or merge', () => {
    const night = recordGame([
      { name: 'Team X', total: 3 },
      { name: 'Team X', total: 7 },
    ])
    const later = recordGame([
      { name: 'Team X', total: 1 },
      { name: 'Team X', total: 2 },
    ])
    // Two entries throughout: totals stay separate even though the names
    // are identical.
    expect(later.entries).toHaveLength(2)
    expect(nightTotals(later).map((row) => row.total)).toEqual([9, 4])
    expect(nightChampions(later)).toEqual(['Team X'])
  })

  it('a renamed team keeps its running total (name is display-only)', () => {
    recordGame([
      { name: 'Red', total: 5 },
      { name: 'Blue', total: 2 },
    ])
    const later = recordGame([
      { name: 'Crimson', total: 3 },
      { name: 'Blue', total: 1 },
    ])
    expect(nightTotals(later)).toEqual([
      { name: 'Crimson', total: 8, rank: 1 },
      { name: 'Blue', total: 3, rank: 2 },
    ])
  })

  it('a roster-size change starts a fresh night instead of misfolding', () => {
    recordGame([
      { name: 'Red', total: 5 },
      { name: 'Blue', total: 2 },
    ])
    const fresh = recordGame([
      { name: 'Solo', total: 9 },
      { name: 'Duo', total: 1 },
      { name: 'Trio', total: 0 },
    ])
    expect(fresh.games).toBe(1)
    expect(fresh.entries).toEqual([
      { name: 'Solo', games: [9] },
      { name: 'Duo', games: [1] },
      { name: 'Trio', games: [0] },
    ])
  })

  it('discards a stale night (older than 12h since the last game) and seeds fresh', () => {
    seedNight(NIGHT_STALE_MS + 60_000, [{ name: 'Old', games: [3] }])
    const night = recordGame([{ name: 'New', total: 1 }])
    expect(night.games).toBe(1)
    expect(night.entries).toEqual([{ name: 'New', games: [1] }])
  })

  it('keeps a night exactly at the 12h boundary (strictly older is stale)', () => {
    // The boundary is exact (now - lastGameAt == NIGHT_STALE_MS must still
    // absorb), so freeze the clock: real time advances between seedNight's
    // and recordGame's Date.now() calls, and a single millisecond of drift
    // flips the strict > comparison to stale (observed as a CI-only failure
    // on the pull_request run while the local suite passed).
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      seedNight(NIGHT_STALE_MS, [{ name: 'Edge', games: [3] }])
      const night = recordGame([{ name: 'Edge', total: 2 }])
      expect(night.games).toBe(2)
      expect(night.entries).toEqual([{ name: 'Edge', games: [3, 2] }])
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('corrupt and unavailable storage', () => {
  it('discards corrupt JSON and seeds fresh', () => {
    storage.set(NIGHT_KEY, '{not json')
    const night = recordGame([{ name: 'New', total: 1 }])
    expect(night.games).toBe(1)
    expect(peekNight()).toEqual(night)
  })

  it('discards a wrong-version or malformed night and seeds fresh', () => {
    storage.set(NIGHT_KEY, JSON.stringify({ version: 99, entries: 'nope' }))
    const night = recordGame([{ name: 'New', total: 1 }])
    expect(night.games).toBe(1)
    // Entries that are not {name, games[]} shapes are rejected too
    storage.set(
      NIGHT_KEY,
      JSON.stringify({ version: 1, startedAt: 1, lastGameAt: 1, games: 1, entries: [{ name: 5 }] }),
    )
    expect(getActiveNight()).toBeNull()
    const again = recordGame([{ name: 'New', total: 2 }])
    expect(again.entries).toEqual([{ name: 'New', games: [2] }])
  })

  it('keeps working when storage reads throw', () => {
    vi.spyOn(window.localStorage, 'getItem').mockImplementation(() => {
      throw new Error('unavailable')
    })
    const night = recordGame([{ name: 'New', total: 4 }])
    expect(night.games).toBe(1)
  })

  it('keeps working when storage writes throw: the session still returns', () => {
    vi.spyOn(window.localStorage, 'setItem').mockImplementation(() => {
      throw new Error('quota')
    })
    const night = recordGame([{ name: 'New', total: 4 }])
    expect(night.entries).toEqual([{ name: 'New', games: [4] }])
  })
})

describe('staleness', () => {
  it('isStaleNight measures from the most recent game, not the first', () => {
    const night: NightSession = {
      version: 1,
      startedAt: Date.now() - NIGHT_STALE_MS - 3_600_000,
      lastGameAt: Date.now() - 60_000,
      games: 5,
      entries: [{ name: 'Red', games: [1, 1, 1, 1, 1] }],
    }
    // The night started over 13h ago but the last game was a minute ago.
    expect(isStaleNight(night)).toBe(false)
  })

  it('getActiveNight clears a stale session on read', () => {
    seedNight(NIGHT_STALE_MS + 1000, [{ name: 'Old', games: [3] }])
    expect(getActiveNight()).toBeNull()
    expect(storage.has(NIGHT_KEY)).toBe(false)
  })
})

describe('standings helpers', () => {
  it('nightTotals sorts by total with competition ranking (1, 1, 3)', () => {
    const night: NightSession = {
      version: 1,
      startedAt: 1,
      lastGameAt: 2,
      games: 2,
      entries: [
        { name: 'Bronze', games: [1, 1] },
        { name: 'Gold', games: [5, 5] },
        { name: 'Silver', games: [4, 6] },
      ],
    }
    expect(nightTotals(night)).toEqual([
      { name: 'Gold', total: 10, rank: 1 },
      { name: 'Silver', total: 10, rank: 1 },
      { name: 'Bronze', total: 2, rank: 3 },
    ])
  })

  it('nightChampions returns every name tied for the top total', () => {
    const night: NightSession = {
      version: 1,
      startedAt: 1,
      lastGameAt: 2,
      games: 1,
      entries: [
        { name: 'A', games: [3] },
        { name: 'B', games: [3] },
        { name: 'C', games: [1] },
      ],
    }
    expect(nightChampions(night)).toEqual(['A', 'B'])
  })
})

describe('clearNightStorage', () => {
  it('removes the session and tolerates a missing key', () => {
    recordGame([{ name: 'Red', total: 1 }])
    expect(storage.has(NIGHT_KEY)).toBe(true)
    clearNightStorage()
    expect(storage.has(NIGHT_KEY)).toBe(false)
    expect(() => clearNightStorage()).not.toThrow()
  })
})
