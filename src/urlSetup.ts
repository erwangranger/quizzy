// Explicit game setup from the URL, so one shared link can open the Starter
// pre-filled: ?lang=fr sets the interface and question language, ?players=2
// sets the roster size (two or more players default to pass-and-play; see
// store.setSetup). Both are optional and combine with ?bank=. An invalid value
// is ignored, never thrown: the game then starts from its normal defaults.
// Applied in main.ts after the ?bank= preset, and never above the roster cap.
import type { Lang } from './questions/schema'
import { MAX_PLAYERS } from './store/store'

export const LANG_PARAM = 'lang'
export const PLAYERS_PARAM = 'players'

export interface UrlSetup {
  lang?: Lang
  players?: number
}

export function parseUrlSetup(href: string = window.location.href): UrlSetup {
  let params: URLSearchParams
  try {
    params = new URL(href).searchParams
  } catch {
    return {}
  }
  const setup: UrlSetup = {}
  const lang = params.get(LANG_PARAM)?.trim().toLowerCase()
  if (lang === 'en' || lang === 'fr') setup.lang = lang
  const players = params.get(PLAYERS_PARAM)?.trim() ?? ''
  if (/^\d+$/.test(players)) {
    const count = Number(players)
    if (count >= 1 && count <= MAX_PLAYERS) setup.players = count
  }
  return setup
}
