// Live question counts for the launcher's shipped banks, computed from the
// bank files at render time (never hardcoded): the Starter's chips and the
// About list show how many questions each file actually yields after the
// same normalization the ?bank= loader runs, so a displayed count always
// matches what clicking that bank would load. Counts are fetched lazily by
// the first surface that shows them (the Starter's custom fold opening, or
// an About mount) and cached per file for the page's lifetime; a fetch or
// parse that fails leaves the count unknown and the label falls back to the
// bare bank name instead of ever showing a wrong number.
import { ref } from 'vue'
import { customQuizzes } from './shippedBanks'
import { normalizeCustomBank } from './customBank'
import { bundledPoolIndexLoaded } from './questions/bundled'

// file -> playable question count; null while unknown (not yet fetched, or
// the fetch/parse failed). Reactive so chip labels re-render as counts land.
const counts = ref<Record<string, number | null>>({})
// One fetch pass per page load; later callers hit the cache.
let requested = false

// The bank file's known count, or null when it is not (yet) known.
export function bankCount(file: string): number | null {
  return counts.value[file] ?? null
}

// "Canada sample" or "Canada sample (5)": the count suffix appears only once
// the file's real count is known, so an unknown count never renders as "(?)".
export function bankCountLabel(name: string, file: string): string {
  const n = bankCount(file)
  return n === null ? name : `${name} (${n})`
}

// Fetch and normalize every shipped bank file once per page load. Called by
// the Starter when its custom fold expands and by About when it mounts; the
// shared cache makes every later call a no-op. Files load relative to the
// page (same resolution the ?bank= fetch uses), so the counts always reflect
// the files actually served, including after a new deploy.
export async function loadBankCounts(): Promise<void> {
  if (requested) return
  requested = true
  // Counts must match what a click loads, and that check runs against every
  // bundled language, so wait for both banks before normalizing.
  const pool = await bundledPoolIndexLoaded()
  await Promise.all(
    customQuizzes.map(async (quiz) => {
      counts.value[quiz.file] = null
      try {
        const res = await fetch(quiz.file)
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const normalized = normalizeCustomBank(await res.json(), pool)
        counts.value[quiz.file] = normalized.questions.length
      } catch {
        // Unknown count: the label falls back to the bare name. The bank
        // itself still loads fine through the chips, so this is not an
        // error the player has to see.
      }
    }),
  )
}

// Test isolation: clears the cache so one test's fetches (or the module-global
// `requested` flag) cannot leak into the next. Same discipline as
// setCustomBank([]) for the custom-bank module state.
export function resetBankCounts(): void {
  counts.value = {}
  requested = false
}
