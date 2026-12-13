#!/usr/bin/env node
// Template census over the question pool, and generator of the budget file
// the template gate (scripts/question-validation.mjs) enforces.
//
// Scope is the gate's scope: questions/*.json plus questions/pending/*.json.
// The launcher banks (public/) are out of scope, exactly like the
// near-duplicate scan.
//
// Outputs:
//  1. Regenerates scripts/template-budgets.json: one "schema|category|lang":
//     count entry per non-empty cell plus "_default" for new cells. Budgets
//     are zero-growth: the count at adoption IS the budget. A regeneration
//     that raises a cell prints a loud BUDGET RAISED block — raising a
//     budget is a hand decision that must be justified in the PR body,
//     never a silent side effect of rerunning the census.
//  2. Prints a per-(category, lang) report: raw count, templated count +
//     share, per-schema counts, largest single-schema share. Cells whose
//     largest schema holds >= 15% of the cell are flagged: that is the
//     pinned trip-wire for the deferred per-game draw-constraint decision
//     (kanban t_cc14f475, comment 197).
//
// Tokenization mirrors the validator exactly (lowercase, NFD, strip accents,
// non-alnum -> space): the schema patterns are written against that
// normalized form, via matchTemplateSchema() from the module itself — this
// script holds no rules of its own. Node builtins only.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { matchTemplateSchema } from './question-validation.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = join(SCRIPT_DIR, '..')
const QUESTIONS_DIR = join(REPO_ROOT, 'questions')
const PENDING_DIR = join(QUESTIONS_DIR, 'pending')
const BUDGETS_PATH = join(SCRIPT_DIR, 'template-budgets.json')
const DEFAULT_BUDGET = 3
const TRIP_WIRE_SHARE = 0.15

const jsonFiles = (dir) =>
  readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => join(dir, f))

let files
try {
  files = jsonFiles(QUESTIONS_DIR)
} catch {
  console.error(`template census: no questions/ directory at ${QUESTIONS_DIR}`)
  process.exit(1)
}
if (existsSync(PENDING_DIR)) files.push(...jsonFiles(PENDING_DIR))
if (files.length === 0) {
  console.error('template census: no question files found')
  process.exit(1)
}

// The census must never regenerate budgets from a partial pool: an
// unparseable file would silently shrink cells. Abort instead.
const questions = []
for (const path of files) {
  let data
  try {
    data = JSON.parse(readFileSync(path, 'utf8'))
  } catch (e) {
    console.error(`template census: ${path} does not parse (${e.message}) — fix the tree before running the census`)
    process.exit(1)
  }
  if (!Array.isArray(data)) {
    console.error(
      `template census: ${path} is not an array of question objects — fix the tree before running the census`,
    )
    process.exit(1)
  }
  for (const q of data) questions.push({ file: path, ...q })
}

// Count per (schema, category, lang) over the whole pool.
const cells = new Map()
let templatedTotal = 0
for (const q of questions) {
  if (typeof q.question !== 'string') continue
  if ((q.lang !== 'en' && q.lang !== 'fr') || typeof q.category !== 'string') continue
  const schema = matchTemplateSchema(q.question, q.lang)
  if (!schema) continue
  templatedTotal++
  const key = `${schema}|${q.category}|${q.lang}`
  cells.set(key, (cells.get(key) ?? 0) + 1)
}

// Raw counts per (category, lang) over every question with a usable cell key.
const rawCells = new Map()
for (const q of questions) {
  if ((q.lang !== 'en' && q.lang !== 'fr') || typeof q.category !== 'string') continue
  const key = `${q.category}|${q.lang}`
  rawCells.set(key, (rawCells.get(key) ?? 0) + 1)
}

// --- Report -----------------------------------------------------------------
const cellKeys = [...rawCells.keys()].sort()
const pad = (s, n) => (s + ' '.repeat(n)).slice(0, n)
console.log(`template census — scope: questions/*.json + questions/pending/*.json`)
console.log(
  `files: ${files.length}, questions: ${questions.length}, templated: ${templatedTotal} (${questions.length ? ((100 * templatedTotal) / questions.length).toFixed(1) : '0.0'}%)\n`,
)
console.log(
  `${pad('category', 17)} ${pad('lang', 4)} ${pad('raw', 5)} ${pad('templ', 6)} ${pad('share', 7)} per-schema counts / largest single-schema share`,
)
const tripWires = []
for (const key of cellKeys) {
  const [category, lang] = key.split('|')
  const raw = rawCells.get(key)
  const schemaCounts = [...cells.entries()]
    .filter(([cellKey]) => cellKey.endsWith(`|${key}`))
    .map(([cellKey, n]) => ({ schema: cellKey.split('|')[0], n }))
    .sort((a, b) => b.n - a.n || a.schema.localeCompare(b.schema))
  const templated = schemaCounts.reduce((sum, s) => sum + s.n, 0)
  const share = raw ? templated / raw : 0
  const largest = schemaCounts[0]
  const largestShare = raw && largest ? largest.n / raw : 0
  const detail = schemaCounts.length
    ? `${schemaCounts.map((s) => `${s.schema}=${s.n}`).join(', ')} / largest ${largest.schema} ${(100 * largestShare).toFixed(1)}%`
    : '-'
  console.log(
    `${pad(category, 17)} ${pad(lang, 4)} ${pad(String(raw), 5)} ${pad(String(templated), 6)} ${pad(`${(100 * share).toFixed(1)}%`, 7)} ${detail}`,
  )
  if (largest && largestShare >= TRIP_WIRE_SHARE) {
    tripWires.push(
      `  ${category}/${lang}: ${largest.schema} ${largest.n}/${raw} = ${(100 * largestShare).toFixed(1)}% (>= 15%)`,
    )
  }
}
console.log('')
if (tripWires.length > 0) {
  console.log(`trip-wire — registered schema at or above 15% of a cell (draw-constraint trigger):`)
  for (const line of tripWires) console.log(line)
} else {
  console.log(`trip-wire — no registered schema reaches 15% of any cell`)
}

// --- Budget file ------------------------------------------------------------
const budgetLines = [...cells.entries()]
  .filter(([, n]) => n >= 1)
  .map(([key, n]) => [key, n])
  .sort((a, b) => a[0].localeCompare(b[0]))

let previous = null
if (existsSync(BUDGETS_PATH)) {
  try {
    previous = JSON.parse(readFileSync(BUDGETS_PATH, 'utf8'))
  } catch {
    previous = null
  }
}
const raised = []
if (previous && typeof previous === 'object') {
  for (const [key, n] of budgetLines) {
    if (Number.isInteger(previous[key]) && n > previous[key]) raised.push(`  ${key}: ${previous[key]} -> ${n}`)
  }
}

const budgets = { _default: DEFAULT_BUDGET }
for (const [key, n] of budgetLines) budgets[key] = n
writeFileSync(BUDGETS_PATH, JSON.stringify(budgets, null, 2) + '\n')

console.log(
  `\nbudgets written to scripts/template-budgets.json: ${budgetLines.length} cell(s) + _default=${DEFAULT_BUDGET}`,
)
if (raised.length > 0) {
  console.log(`BUDGET RAISED — zero-growth violation unless justified in the PR body:`)
  for (const line of raised) console.log(line)
} else {
  console.log(`raised vs previous file: none`)
}
