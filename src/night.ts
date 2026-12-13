// Night session: cumulative standings across consecutive games (t_1602af19).
// A hosted quiz night is several rounds, but the game tally resets at every
// new game and rematch, so there is no night champion. The night session
// carries player names plus per-game points across games; it lives in
// localStorage so it survives a reload or app restart between games. It is
// a second persistence surface beside the saved game: the two features use
// disjoint keys, never read each other's state, and a saved-game resume
// must leave the night untouched (pinned in store.test.ts).

export interface NightEntry {
  name: string
  // Points earned in each finished game of the night, in the order the
  // games ended. One row per game so the standings can show the running
  // picture, not only the sum.
  games: number[]
}

export interface NightSession {
  version: number
  // Epoch ms of the first and the most recent game-over of the night.
  startedAt: number
  lastGameAt: number
  games: number
  entries: NightEntry[]
}

// One finished game, folded into the night at game over.
export interface GameResult {
  name: string
  total: number
}

export const NIGHT_KEY = 'quizzy.night-session'
// Bump when the persisted shape changes: an older night is discarded, not
// migrated (same contract as the saved game's version).
const NIGHT_VERSION = 1

// The night clears when its state is older than about 12 hours: a forgotten
// "End Night" must not leak into tomorrow evening's games. Age is measured
// from the most recent game, not the first, so a long evening that crosses
// the 12-hour mark is not cut off mid-night.
export const NIGHT_STALE_MS = 12 * 60 * 60 * 1000

function isNightSession(data: unknown): data is NightSession {
  if (!data || typeof data !== 'object') return false
  const night = data as Partial<NightSession>
  return (
    night.version === NIGHT_VERSION &&
    typeof night.startedAt === 'number' &&
    typeof night.lastGameAt === 'number' &&
    typeof night.games === 'number' &&
    Array.isArray(night.entries) &&
    night.entries.every(
      (entry) =>
        entry !== null &&
        typeof entry === 'object' &&
        typeof (entry as NightEntry).name === 'string' &&
        Array.isArray((entry as NightEntry).games) &&
        (entry as NightEntry).games.every((points) => typeof points === 'number' && Number.isFinite(points)),
    )
  )
}

function writeNight(night: NightSession): void {
  try {
    window.localStorage.setItem(NIGHT_KEY, JSON.stringify(night))
  } catch {
    // Storage unavailable (private mode, quota): the night still renders
    // this visit from the returned session, it just cannot survive a reload.
  }
}

export function clearNightStorage(): void {
  try {
    window.localStorage.removeItem(NIGHT_KEY)
  } catch {
    // ignore
  }
}

// The night from localStorage, or null when there is none or it is corrupt
// (discarded silently, like the saved game; the game must work when storage
// is unavailable). No staleness check here: readers that need the live
// session use getActiveNight().
export function peekNight(): NightSession | null {
  try {
    const raw = window.localStorage.getItem(NIGHT_KEY)
    if (!raw) return null
    const data: unknown = JSON.parse(raw)
    if (!isNightSession(data)) {
      clearNightStorage()
      return null
    }
    return data
  } catch {
    clearNightStorage()
    return null
  }
}

export function isStaleNight(night: NightSession, now: number = Date.now()): boolean {
  return now - night.lastGameAt > NIGHT_STALE_MS
}

// The live night for the current evening: null when there is none or the
// stored one went stale (cleared lazily on read, so a forgotten night is
// gone the next time anything looks at it).
export function getActiveNight(): NightSession | null {
  const night = peekNight()
  if (!night) return null
  if (isStaleNight(night)) {
    clearNightStorage()
    return null
  }
  return night
}

// Fold a finished game into the night at game over, creating the session on
// the first game. Writes the updated session to storage and returns it (the
// caller keeps it in pinia state for rendering; storage is the durable copy).
export function recordGame(results: GameResult[]): NightSession {
  const now = Date.now()
  const existing = getActiveNight()
  // Entries are keyed by player entry index, not by name: two teams may
  // share a name and names are editable between games, so the roster slot
  // is the only stable identity across a night. The trade-off: if the
  // roster is reordered between games (players swap seats), the night's
  // points follow the seat, not the player. A roster of a different size
  // is a different group entirely, so it starts a fresh night instead of
  // folding points into the old one.
  const night: NightSession =
    existing && existing.entries.length === results.length
      ? {
          ...existing,
          lastGameAt: now,
          games: existing.games + 1,
          entries: results.map((result, i) => ({
            name: result.name,
            games: [...existing.entries[i].games, result.total],
          })),
        }
      : {
          version: NIGHT_VERSION,
          startedAt: now,
          lastGameAt: now,
          games: 1,
          entries: results.map((result) => ({ name: result.name, games: [result.total] })),
        }
  writeNight(night)
  return night
}

export interface NightStanding {
  name: string
  total: number
  rank: number
}

// Standings sorted by night total, competition ranking (1, 1, 3…): ties
// share a rank, the same rule as the in-game ranking getter.
export function nightTotals(night: NightSession): NightStanding[] {
  const sorted = night.entries
    .map((entry) => ({
      name: entry.name,
      total: entry.games.reduce((sum, points) => sum + points, 0),
    }))
    .sort((a, b) => b.total - a.total)
  // Built left to right so a tie resolves against the rank already assigned
  // to the row above it (three-way ties included).
  const out: NightStanding[] = []
  sorted.forEach((row, i) => {
    const rank = i > 0 && row.total === out[i - 1].total ? out[i - 1].rank : i + 1
    out.push({ ...row, rank })
  })
  return out
}

// Names holding the highest night total: one champion, or several on a tie.
export function nightChampions(night: NightSession): string[] {
  const standings = nightTotals(night)
  const best = standings[0]?.total ?? 0
  return standings.filter((row) => row.total === best).map((row) => row.name)
}
