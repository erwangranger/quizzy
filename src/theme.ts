// Color scheme selection (issue #23): the single module that knows the scheme
// list and the localStorage key. index.html applies the saved scheme before
// first paint with the same key literal (kept in sync by theme.test.ts); this
// module handles validation, live switching and persistence.
import type { LocaleKey } from './locales'

export const SCHEME_KEY = 'quizzy.color-scheme'

// labelKey is typed as a real locale key so vue-tsc fails the build if a
// scheme ever points at a label that no locale dictionary carries.
export interface SchemeOption {
  id: string
  labelKey: LocaleKey
}

// The curated list. 'default' keeps the upstream look; the rest are the
// shipped alternates. A custom-color editor is explicitly out of scope (#23).
export const SCHEMES: SchemeOption[] = [
  { id: 'default', labelKey: 'scheme.default' },
  { id: 'dark', labelKey: 'scheme.dark' },
  { id: 'contrast', labelKey: 'scheme.contrast' },
  { id: 'ocean', labelKey: 'scheme.ocean' },
  { id: 'sunset', labelKey: 'scheme.sunset' },
  { id: 'grape', labelKey: 'scheme.grape' },
]

export function isValidScheme(id: string): boolean {
  return SCHEMES.some((s) => s.id === id)
}

// The scheme currently shown: the data-attribute the pre-paint script set, or
// 'default' when storage was unavailable or holds an unknown value.
export function loadScheme(): string {
  const applied = document.documentElement.dataset.scheme
  if (applied && isValidScheme(applied)) return applied
  return 'default'
}

function persistScheme(id: string): void {
  try {
    window.localStorage.setItem(SCHEME_KEY, id)
  } catch {
    // Storage unavailable (private mode, quota): the choice just won't
    // survive a reload. The game keeps working on the default scheme.
  }
}

// Browser-chrome color per scheme (#26): the gradient's TOP stop, the one
// that touches the address bar. Single source is themes.css --c-bg-end;
// this map and index.html's pre-paint copy are both pinned to it by
// theme.test.ts. The pre-paint copy exists because module imports do not
// run before first paint.
export const THEME_COLORS: Record<string, string> = {
  default: '#1187d6',
  dark: '#182238',
  contrast: '#000000',
  ocean: '#0e7490',
  sunset: '#c2410c',
  grape: '#7c3aed',
}

function syncThemeColorMeta(id: string): void {
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', THEME_COLORS[id])
}

// Switch the scheme live (a data-attribute flip, no reload), tint the
// browser chrome to match and remember the choice. Unknown ids are ignored
// so a stale stored value can never blank the page.
export function applyScheme(id: string): void {
  if (!isValidScheme(id)) return
  document.documentElement.dataset.scheme = id
  syncThemeColorMeta(id)
  persistScheme(id)
}
