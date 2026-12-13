// Post-game share card (t_569c267f): composes the text that leaves the
// device when the player taps Share on the game-over modal, plus the URL the
// share carries. The card preview in GameOverModal.vue renders the same
// inputs, so what the player previews is exactly what gets shared. Pure
// module: no DOM, no store access — the component passes the state in.
import type { Category } from './questions/schema'
import { t } from './locales'

// Category emoji, fixed in code and language-neutral (spec of record): one
// per member of the Category union. Typing it Record<Category, string> turns
// any future category addition into a compile error instead of a tofu-box
// share line.
export const CATEGORY_EMOJI: Record<Category, string> = {
  geography: '🌍',
  history: '🏛️',
  science: '🔬',
  'arts-literature': '🎨',
  entertainment: '🎬',
  'sports-leisure': '⚽',
  music: '🎵',
  'food-drink': '🍽️',
  technology: '💻',
  'recent-news': '📰',
  'course-materials': '📚',
  custom: '🧩',
}

// App URL used when the runtime origin cannot serve the app to a recipient
// (Capacitor webviews: capacitor://localhost, http://localhost). Overridable
// at build time with VITE_PUBLIC_APP_URL.
const DEFAULT_APP_URL = 'https://erwangranger.github.io/quizzy/'

// The shape of window.location the URL builder reads. Injectable so tests
// can pin the formula against any origin without touching the real location.
export interface ShareUrlLocation {
  protocol: string
  origin: string
  pathname: string
}

// The URL a share carries: origin + pathname, search and hash stripped by
// construction, never location.href. Two reasons the distinction is a MUST:
// the GitHub Pages deploy lives under /quizzy/, so a bare origin lands
// recipients on a 404; and the player may be sitting on a ?bank=<base64>
// URL whose entire inline deck (potentially hundreds of KB of their own
// content) would be exported to every recipient through location.href.
// A fresh utm_source=share marks sessions arriving from a share so GA4 can
// meter acquisition; it is rebuilt on every share, so second-hand sessions
// re-sharing the app cannot accumulate stale params.
export function appShareUrl(loc: ShareUrlLocation = window.location): string {
  const base =
    loc.protocol === 'https:'
      ? `${loc.origin}${loc.pathname}`
      : ((import.meta.env.VITE_PUBLIC_APP_URL as string | undefined) ?? DEFAULT_APP_URL)
  return `${base}${base.includes('?') ? '&' : '?'}utm_source=share`
}

export interface ShareCategoryCount {
  category: Category
  count: number
}

export interface ShareStandingRow {
  rank: number
  name: string
  points: number
  correct: number
}

// Everything the share text needs, precomputed by the caller from the state
// the game-over modal already renders.
export interface SharePayload {
  solo: boolean
  // The score line exactly as the modal shows it: "Score: 12/15" unweighted,
  // "{points} pts" when Weight by Difficulty is on.
  scoreLine: string
  // Solo only: the localized score message.
  message?: string
  // Solo only: per-category correct-answer counts.
  grid: ShareCategoryCount[]
  // Multiplayer only: one row per team, rank repeated on ties.
  standings: ShareStandingRow[]
  // Rounds actually played (the correct-count denominator).
  total: number
  // True when any rank repeats (the share shows a tie explanation).
  tie: boolean
  // True while a quizmaster tie-break question is pending: the share shows
  // the pending line and never declares a winner.
  tieBreakPending: boolean
}

// The share text. Solo: title, score, emoji grid, message, URL. Multiplayer:
// title, standings (plain numbers, ranks repeated on ties), a tie line
// (pending wording only while the tie-break question is drawn), URL.
export function buildShareText(p: SharePayload): string {
  const lines: string[] = [t('app.title')]
  if (p.solo) {
    lines.push(p.scoreLine)
    if (p.grid.length > 0) {
      lines.push(p.grid.map((cell) => `${CATEGORY_EMOJI[cell.category]} ${cell.count}`).join(' · '))
    }
    if (p.message) lines.push(p.message)
  } else {
    for (const row of p.standings) {
      lines.push(
        `${row.rank}. ${row.name} · ${t('gameover.points', { points: row.points })} · ${t(
          'gameover.correct',
          { correct: row.correct, total: p.total },
        )}`,
      )
    }
    if (p.tie) lines.push(p.tieBreakPending ? t('share.tiePending') : t('share.tieTied'))
  }
  lines.push(t('share.cta', { url: appShareUrl() }))
  return lines.join('\n')
}
