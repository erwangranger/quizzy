#!/usr/bin/env node
// Moves reviewed questions out of questions/pending/ into the shipped bank for
// their category — recent-news → questions/recent-news.json (en) /
// questions/fr-recent-news.json (fr), course-materials →
// questions/course-materials_en.json / questions/course-materials_fr.json, and
// the nine general-knowledge categories → questions/general-knowledge_{en,fr}.json —
// then runs the validator. Run on the review branch before merging.
//
// Safety contract (every point aborts BEFORE any disk write):
//  1. Every pending file is parsed and distributed into memory first, so a
//     malformed JSON file aborts the whole run with all data intact
//     (flush-then-delete).
//  2. A reviewed question whose category+lang has no shipped bank is a hard
//     error: the run exits non-zero and changes nothing, instead of silently
//     dropping the question.
//  3. The full validation (same rules as scripts/validate-questions.mjs, plus
//     the launcher-bank gate) runs on the in-memory post-promotion state, so
//     a validation failure can never leave mutated bank files or deleted
//     pending files behind.
//  4. A pending file is deleted only when every one of its questions was
//     promoted. Files with questions still awaiting review (reviewed:false)
//     are rewritten with just those leftovers, so nothing is ever dropped
//     from the working tree: promoted questions land in a bank, the rest
//     survive in questions/pending/ for the next review pass.
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gateLauncherBanks, validateQuestionFiles } from './question-validation.mjs'

// Resolved from this script's location, not the cwd, so the final on-disk
// validation runs no matter where the script was invoked from.
const VALIDATOR = fileURLToPath(new URL('./validate-questions.mjs', import.meta.url))

const PENDING_DIR = join('questions', 'pending')
const BANKS = {
  'recent-news': { en: join('questions', 'recent-news.json'), fr: join('questions', 'fr-recent-news.json') },
  'course-materials': {
    en: join('questions', 'course-materials_en.json'),
    fr: join('questions', 'course-materials_fr.json'),
  },
  music: { en: join('questions', 'general-knowledge_en.json'), fr: join('questions', 'general-knowledge_fr.json') },
  'food-drink': {
    en: join('questions', 'general-knowledge_en.json'),
    fr: join('questions', 'general-knowledge_fr.json'),
  },
  technology: {
    en: join('questions', 'general-knowledge_en.json'),
    fr: join('questions', 'general-knowledge_fr.json'),
  },
  science: { en: join('questions', 'general-knowledge_en.json'), fr: join('questions', 'general-knowledge_fr.json') },
  'arts-literature': {
    en: join('questions', 'general-knowledge_en.json'),
    fr: join('questions', 'general-knowledge_fr.json'),
  },
  entertainment: {
    en: join('questions', 'general-knowledge_en.json'),
    fr: join('questions', 'general-knowledge_fr.json'),
  },
  'sports-leisure': {
    en: join('questions', 'general-knowledge_en.json'),
    fr: join('questions', 'general-knowledge_fr.json'),
  },
  geography: { en: join('questions', 'general-knowledge_en.json'), fr: join('questions', 'general-knowledge_fr.json') },
  history: { en: join('questions', 'general-knowledge_en.json'), fr: join('questions', 'general-knowledge_fr.json') },
}

if (!existsSync(PENDING_DIR)) {
  console.log('No questions/pending/ directory — nothing to promote.')
  process.exit(0)
}

// Bank files load on first use; a first course-materials promotion creates
// its bank file instead of failing on a missing one.
const banks = new Map()
const bankFor = (path) => {
  if (!banks.has(path)) {
    banks.set(path, existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : [])
  }
  return banks.get(path)
}

// Pass 1 — parse and distribute every pending file into memory. Nothing on
// disk changes here: a malformed file aborts the run with all data intact,
// and a reviewed question with no destination aborts before any write.
const pendingFiles = readdirSync(PENDING_DIR).filter((f) => f.endsWith('.json'))
const perFile = new Map() // file → { promoted: [...], kept: [...], total }
const noDest = []

for (const file of pendingFiles) {
  const path = join(PENDING_DIR, file)
  let qs
  try {
    qs = JSON.parse(readFileSync(path, 'utf8'))
  } catch (e) {
    console.error(`FATAL: ${file} is not valid JSON (${e.message}).`)
    console.error('Aborting before any disk write: questions/pending/ and the bank files are unchanged.')
    process.exit(1)
  }
  if (!Array.isArray(qs)) {
    console.error(`FATAL: ${file} must be an array of question objects.`)
    console.error('Aborting before any disk write: questions/pending/ and the bank files are unchanged.')
    process.exit(1)
  }
  const entry = { promoted: [], kept: [], total: qs.length }
  for (const q of qs) {
    const dest = q.reviewed === true ? BANKS[q.category]?.[q.lang] : undefined
    if (dest) {
      bankFor(dest).push(q)
      entry.promoted.push(q)
    } else if (q.reviewed === true) {
      // Warn for every dropped reviewed question, not just unknown
      // categories: a valid category with a bad lang also lands here.
      noDest.push({ file, q })
    } else {
      entry.kept.push(q)
    }
  }
  perFile.set(file, entry)
}

if (noDest.length > 0) {
  console.error(`${noDest.length} reviewed question(s) have no shipped bank to promote into:`)
  for (const { file, q } of noDest) {
    console.error(`  ${file} [${q.id}]: category ${JSON.stringify(q.category)} lang ${JSON.stringify(q.lang)}`)
  }
  console.error('Aborting before any disk write: questions/pending/ and the bank files are unchanged.')
  console.error(
    'Add the missing category/lang to BANKS in scripts/promote-pending.mjs (or fix the question), then re-run.',
  )
  process.exit(1)
}

const promoted = [...perFile.values()].reduce((n, f) => n + f.promoted.length, 0)
const keptTotal = [...perFile.values()].reduce((n, f) => n + f.kept.length, 0)
const parsedTotal = [...perFile.values()].reduce((n, f) => n + f.total, 0)

// Inventory gate: say what is about to happen before touching anything.
console.log(`Promoting from ${pendingFiles.length} pending file(s), ${parsedTotal} question(s):`)
for (const file of pendingFiles) {
  const { promoted: p, kept, total } = perFile.get(file)
  console.log(`  ${file}: ${total} question(s) — ${p.length} reviewed to promote, ${kept.length} awaiting review`)
}

// In-memory validation gate — the same rules scripts/validate-questions.mjs
// enforces on disk, applied to the post-promotion state before any write.
// The ID/text universe below equals the post-run tree: existing bank files as
// they are now, plus every promoted question (under its original pending
// path, so a near-duplicate against shipped banks fails at error severity
// exactly as the on-disk validator flags it before promotion) and the
// leftover questions that will remain in questions/pending/.
const validationEntries = []
for (const f of readdirSync('questions').filter((f) => f.endsWith('.json'))) {
  const path = join('questions', f)
  validationEntries.push({ path, questions: JSON.parse(readFileSync(path, 'utf8')), pending: false })
}
for (const file of pendingFiles) {
  const { promoted: p, kept } = perFile.get(file)
  const path = join(PENDING_DIR, file)
  if (p.length > 0) validationEntries.push({ path, questions: p, pending: true })
  if (kept.length > 0) validationEntries.push({ path, questions: kept, pending: true })
}

const { errors, warnings, seenIds, seenTexts } = validateQuestionFiles(validationEntries)
gateLauncherBanks({
  seenIds,
  seenTexts,
  fail: (file, id, msg) => errors.push(`${file}${id ? ` [${id}]` : ''}: ${msg}`),
  log: () => {},
})

if (errors.length > 0) {
  console.error(`${errors.length} validation error(s) in the post-promotion state — aborting before any disk write:`)
  for (const e of errors) console.error(`  - ${e}`)
  console.error('questions/pending/ and the bank files are unchanged.')
  process.exit(1)
}
if (warnings.length > 0) {
  console.warn(`${warnings.length} warning(s):`)
  for (const w of warnings) console.warn(`  - ${w}`)
}

// Pass 2 — flush the banks to disk first.
for (const [path, questions] of banks) {
  if (questions.length > 0) writeFileSync(path, JSON.stringify(questions, null, 2) + '\n')
}

// Pass 3 — only now settle the pending files: delete the fully promoted ones,
// rewrite the others with the questions still awaiting review.
let deletedFiles = 0
let rewrittenFiles = 0
for (const file of pendingFiles) {
  const { kept } = perFile.get(file)
  const path = join(PENDING_DIR, file)
  if (kept.length === 0) {
    rmSync(path)
    deletedFiles++
  } else {
    writeFileSync(path, JSON.stringify(kept, null, 2) + '\n')
    rewrittenFiles++
  }
}
if (existsSync(PENDING_DIR) && readdirSync(PENDING_DIR).length === 0) rmSync(PENDING_DIR, { recursive: true })

// Ledger — the before/after accounting for this run.
for (const file of pendingFiles) {
  const { promoted: p, kept, total } = perFile.get(file)
  if (kept.length === 0) console.log(`  ${file}: ${p.length}/${total} promoted, file deleted`)
  else
    console.log(`  ${file}: ${p.length}/${total} promoted, ${kept.length} kept in questions/pending/ (awaiting review)`)
}
console.log(
  `Promoted ${promoted} reviewed question(s), kept ${keptTotal} unreviewed in questions/pending/ (deleted ${deletedFiles} file(s), rewrote ${rewrittenFiles}).`,
)

// Accounting gate: every parsed question must be either promoted into a bank
// or kept in its pending file. This is unreachable by construction; if it
// ever fires, the bookkeeping above is broken and the tree must be checked
// against git before anything else happens.
if (promoted + keptTotal !== parsedTotal) {
  console.error(
    `FATAL: accounting mismatch: ${parsedTotal} parsed, ${promoted} promoted, ${keptTotal} kept — ${parsedTotal - promoted - keptTotal} unaccounted for. Verify questions/pending/ and the bank files against git before continuing.`,
  )
  process.exit(1)
}

execFileSync('node', [VALIDATOR], { stdio: 'inherit' })
