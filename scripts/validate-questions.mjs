#!/usr/bin/env node
// Validates every questions/*.json file against the section-5 data model:
// field rules, ID uniqueness and duplicate question text. Exits non-zero on
// any error. Also covers questions/pending/ (generated, not yet reviewed) and
// flags near-duplicate question text: a warning between shipped banks, an
// error when a pending question is involved. Zero-dependency (Node builtins
// only) so CI needs nothing extra.
//
// Also gates the launcher's shipped banks (src/shippedBanks.ts, the shared
// customQuizzes list rendered by both About.vue and the Starter): every
// launched bank must pass the shipped-bank gate, and every bank in
// public/ must be launched (see docs/BACKLOG.md, "Decisions to keep").
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const CATEGORIES = ['geography', 'history', 'science', 'arts-literature', 'entertainment', 'sports-leisure', 'music', 'food-drink', 'technology', 'recent-news', 'course-materials']
const QUESTIONS_DIR = 'questions'
const PENDING_DIR = join(QUESTIONS_DIR, 'pending')
const NEAR_DUPLICATE = 0.8

const errors = []
const warnings = []
const seenIds = new Map()
const seenTexts = new Map()

function fail(file, id, msg) {
  errors.push(`${file}${id ? ` [${id}]` : ''}: ${msg}`)
}

function jsonFiles(dir) {
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => join(dir, f))
}

let files
try {
  files = jsonFiles(QUESTIONS_DIR)
} catch {
  console.log('No questions/ directory found — nothing to validate.')
  process.exit(0)
}
if (existsSync(PENDING_DIR)) files.push(...jsonFiles(PENDING_DIR))

if (files.length === 0) {
  console.log('No question files found — nothing to validate.')
  process.exit(0)
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/
const HTML_ENTITY = /&[a-zA-Z]+;|&#\d+;|&#x[0-9a-fA-F]+;/
const MONTH_YEAR = /(January|February|March|April|May|June|July|August|September|October|November|December|janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre) 20\d{2}/

// Normalized token set of a question, for near-duplicate detection
function tokens(text) {
  return new Set(
    text
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length > 0),
  )
}

function jaccard(a, b) {
  let shared = 0
  for (const t of a) if (b.has(t)) shared++
  const denom = a.size + b.size - shared
  // Two empty token sets (e.g. questions of only punctuation) have no
  // similarity: 0/0 would be NaN, and NaN < NEAR_DUPLICATE is false, which
  // reported the pair as a near-duplicate with "similarity NaN".
  return denom === 0 ? 0 : shared / denom
}

// Same boundary rule as src/questions/schema.ts: a ., ! or ? run followed
// (after optional whitespace) by a word starting with a letter, with at
// least three letters before the punctuation so abbreviations like "Dr."
// ("The Cabinet of Dr. Caligari") stay inside their sentence. Boundaries
// are counted, so trailing punctuation never adds a phantom sentence.
const SENTENCE_BOUNDARY = /(?<=\p{L}{3})[.!?]+\s*(?=\p{L})|(?<=\p{L})[.!?]+(?=\p{L})/gu

function countSentences(text) {
  return (text.match(SENTENCE_BOUNDARY)?.length ?? 0) + 1
}

const allQuestions = []

for (const path of files) {
  let data
  try {
    data = JSON.parse(readFileSync(path, 'utf8'))
  } catch (e) {
    fail(path, null, `invalid JSON: ${e.message}`)
    continue
  }
  if (!Array.isArray(data)) {
    fail(path, null, 'file must be an array of question objects')
    continue
  }

  data.forEach((q, i) => {
    const id = typeof q.id === 'string' ? q.id : `(index ${i})`

    if (typeof q.id !== 'string' || q.id.length === 0) fail(path, id, 'id must be a non-empty string')
    if (seenIds.has(q.id)) fail(path, id, `duplicate id (also in ${seenIds.get(q.id)})`)
    else seenIds.set(q.id, path)

    const prefix = typeof q.id === 'string' ? q.id.split('-')[0] : ''
    if (q.origin === 'human' && !/^[a-z-]+-\d{4}$/.test(q.id ?? '')) {
      fail(path, id, `human id must match <category-prefix>-<4 digits>, got "${q.id}"`)
    }
    if (q.origin === 'claude' && !/^news-\d{8}-\d{2}$/.test(q.id ?? '') && !/^[a-z-]+-\d{4}$/.test(q.id ?? '')) {
      fail(path, id, `claude id must match <category-prefix>-<4 digits> or news-YYYYMMDD-<nn>, got "${q.id}"`)
    }
    if (prefix === 'news' && q.origin !== 'claude') fail(path, id, 'news- ids are reserved for claude-origin questions')

    if (q.lang !== 'en' && q.lang !== 'fr') fail(path, id, `lang must be "en" or "fr", got ${JSON.stringify(q.lang)}`)
    if (!CATEGORIES.includes(q.category)) fail(path, id, `category must be one of ${CATEGORIES.join(', ')}, got ${JSON.stringify(q.category)}`)
    if (![1, 2, 3].includes(q.difficulty)) fail(path, id, `difficulty must be 1, 2 or 3, got ${JSON.stringify(q.difficulty)}`)

    if (typeof q.question !== 'string' || q.question.trim().length === 0) fail(path, id, 'question must be a non-empty string')
    else if (HTML_ENTITY.test(q.question)) fail(path, id, 'question must be plain text without HTML entities')

    if (typeof q.correct_answer !== 'string' || q.correct_answer.trim().length === 0) fail(path, id, 'correct_answer must be a non-empty string')
    if (!Array.isArray(q.incorrect_answers) || q.incorrect_answers.length !== 4) {
      fail(path, id, 'incorrect_answers must have exactly 4 items')
    } else {
      for (const wrong of q.incorrect_answers) {
        if (typeof wrong !== 'string' || wrong.trim().length === 0) fail(path, id, 'incorrect_answers items must be non-empty strings')
        if (wrong === q.correct_answer) fail(path, id, `incorrect answer equals correct answer: "${wrong}"`)
      }
      // 4 distinct distractors: two identical strings render as identical
      // option buttons, so the trimmed items must be pairwise distinct.
      // Type problems are already reported above.
      if (q.incorrect_answers.every((wrong) => typeof wrong === 'string')) {
        const distinct = new Set(q.incorrect_answers.map((wrong) => wrong.trim()))
        if (distinct.size !== 4) fail(path, id, `incorrect_answers must be 4 distinct values (found ${distinct.size} distinct after trim)`)
      }
    }

    if (typeof q.explanation !== 'string' || q.explanation.trim().length === 0) {
      fail(path, id, 'explanation must be a non-empty string')
    } else {
      if (q.explanation.length > 400) fail(path, id, `explanation exceeds 400 characters (${q.explanation.length})`)
      const sentences = countSentences(q.explanation)
      if (sentences > 3) fail(path, id, `explanation must be 1-3 sentences, found ${sentences}`)
      if (q.correct_answer && q.explanation.includes(q.correct_answer)) {
        // explanation may mention the answer but must add context; a pure restatement is shorter than the answer plus 20 chars
        if (q.explanation.trim().length < q.correct_answer.length + 20) {
          fail(path, id, 'explanation looks like a pure restatement of the answer')
        }
      }
    }

    if (q.source_url !== null && (typeof q.source_url !== 'string' || !/^https?:\/\//.test(q.source_url))) {
      fail(path, id, 'source_url must be an http(s) URL or null')
    }
    if (q.as_of !== null && (typeof q.as_of !== 'string' || !ISO_DATE.test(q.as_of))) {
      fail(path, id, 'as_of must be an ISO date (YYYY-MM-DD) or null')
    }

    if (q.category === 'recent-news') {
      if (q.source_url === null || q.source_url === undefined) fail(path, id, 'recent-news questions require a non-null source_url')
      if (!q.as_of) fail(path, id, 'recent-news questions require as_of')
      if (typeof q.question === 'string' && !MONTH_YEAR.test(q.question)) {
        fail(path, id, 'recent-news question text must be date-anchored (e.g. "In September 2026, ...")')
      }
    }

    if (q.origin !== 'human' && q.origin !== 'claude') fail(path, id, `origin must be "human" or "claude", got ${JSON.stringify(q.origin)}`)
    if (typeof q.reviewed !== 'boolean') fail(path, id, 'reviewed must be a boolean')
  })

  for (const q of data) {
    if (typeof q.question === 'string') {
      const norm = q.question.trim().toLowerCase()
      if (seenTexts.has(norm)) fail(path, q.id, `duplicate question text (also ${seenTexts.get(norm)})`)
      else seenTexts.set(norm, q.id)
      // The trailing slash anchors the prefix: a top-level
      // questions/pending-*.json is a shipped file (warnings), not pending.
      allQuestions.push({ path, id: q.id, lang: q.lang, pending: path.startsWith(PENDING_DIR + '/'), tokens: tokens(q.question) })
    }
  }
}

// Snapshot of the question-file id count, taken before the launcher banks
// feed the same maps below, so the final summary line keeps reporting the
// questions/*.json count accurately.
const questionFileIds = seenIds.size

for (let i = 0; i < allQuestions.length; i++) {
  for (let j = i + 1; j < allQuestions.length; j++) {
    const a = allQuestions[i]
    const b = allQuestions[j]
    if (a.lang !== b.lang) continue
    const score = jaccard(a.tokens, b.tokens)
    if (score < NEAR_DUPLICATE) continue
    const msg = `near-duplicate of [${a.id}] in ${a.path} (similarity ${score.toFixed(2)})`
    if (a.pending || b.pending) fail(b.path, b.id, msg)
    else warnings.push(`${b.path} [${b.id}]: ${msg}`)
  }
}

// Launcher banks: the shared customQuizzes list (src/shippedBanks.ts,
// rendered by About.vue and the Starter) is the content promise. Every bank
// it lists must pass the shipped-bank gate, and every bank shipped in
// public/ must be listed. Exemptions are named per file with a one-line
// reason, never a glob (docs/BACKLOG.md, "Decisions to keep").
const LAUNCHER_SOURCE = join('src', 'shippedBanks.ts')
const PUBLIC_DIR = 'public'
const FULLY_EXEMPT = new Map([
  ['demo-bank.json', 'demos mechanics, not content'],
  ['sample-bank.json', 'demos mechanics, not content'],
])
const SOURCE_EXEMPT = new Map([
  ['logic-bank_en.json', 'self-contained reasoning puzzles, nothing to cite'],
  ['logic-bank_fr.json', 'self-contained reasoning puzzles, nothing to cite'],
])

let launcherBanks = 0
let launcherQuestions = 0
try {
  const source = readFileSync(LAUNCHER_SOURCE, 'utf8')
  const list = source.match(/const customQuizzes = \[([\s\S]*?)\n\]/)
  if (!list) {
    fail(LAUNCHER_SOURCE, null, 'customQuizzes list not found in src/shippedBanks.ts; the launcher is the gate input, do not bypass it')
  } else {
    const launched = [...list[1].matchAll(/\{\s*name:\s*'([^']+)',\s*file:\s*'([^']+)'\s*\}/g)].map((m) => m[2])
    if (launched.length === 0) fail(LAUNCHER_SOURCE, null, 'customQuizzes list parsed but empty')
    for (const file of launched) {
      if (FULLY_EXEMPT.has(file)) {
        console.log(`Launcher bank ${file}: skipped (${FULLY_EXEMPT.get(file)})`)
        continue
      }
      const path = join(PUBLIC_DIR, file)
      if (!existsSync(path)) {
        fail(file, null, 'listed in the launcher but missing from public/')
        continue
      }
      let data
      try {
        data = JSON.parse(readFileSync(path, 'utf8'))
      } catch (e) {
        fail(file, null, `invalid JSON: ${e.message}`)
        continue
      }
      if (!Array.isArray(data)) {
        fail(file, null, 'file must be an array of question objects')
        continue
      }
      launcherBanks++
      data.forEach((q, i) => {
        const id = typeof q.id === 'string' ? q.id : `(index ${i})`
        launcherQuestions++
        if (!Array.isArray(q.incorrect_answers) || q.incorrect_answers.length !== 4) {
          fail(file, id, `incorrect_answers must have exactly 4 items, found ${Array.isArray(q.incorrect_answers) ? q.incorrect_answers.length : typeof q.incorrect_answers}`)
        } else {
          for (const wrong of q.incorrect_answers) {
            if (typeof wrong === 'string' && /\r|\n/.test(wrong)) fail(file, id, 'options must be single-line (no newlines)')
          }
        }
        if (typeof q.correct_answer === 'string' && /\r|\n/.test(q.correct_answer)) fail(file, id, 'options must be single-line (no newlines)')
        if (![1, 2, 3].includes(q.difficulty)) fail(file, id, `difficulty must be 1, 2 or 3, got ${JSON.stringify(q.difficulty)}`)
        if (!SOURCE_EXEMPT.has(file) && (typeof q.source_url !== 'string' || !/^https?:\/\//.test(q.source_url))) {
          fail(file, id, `source_url must be an absolute http(s) URL, got ${JSON.stringify(q.source_url ?? null)}`)
        }
        // Pool-collision invariant: launcher-bank questions feed the same
        // seenIds/seenTexts maps the questions/*.json loop used, so id/text
        // uniqueness holds across pools, not just within questions/.
        // Source-exempt banks (self-contained logic puzzles) contribute
        // texts but not ids, mirroring their lenient source gate.
        if (typeof q.question === 'string') {
          const norm = q.question.trim().toLowerCase()
          if (seenTexts.has(norm)) fail(file, id, `duplicate question text (also ${seenTexts.get(norm)})`)
          else seenTexts.set(norm, q.id)
        }
        if (!SOURCE_EXEMPT.has(file) && typeof q.id === 'string' && q.id.length > 0) {
          if (seenIds.has(q.id)) fail(file, id, `duplicate id (also in ${seenIds.get(q.id)})`)
          else seenIds.set(q.id, file)
        }
      })
      console.log(`Launcher bank ${file}: gated ${data.length} question(s)${SOURCE_EXEMPT.has(file) ? ' (source_url exempt)' : ''}`)
    }
    for (const f of jsonFiles(PUBLIC_DIR)) {
      const base = f.split('/').pop()
      if (!launched.includes(base)) {
        fail(f, null, 'shipped in public/ but not launched in About.vue; add it to customQuizzes or move it out of public/')
      }
    }
  }
} catch (e) {
  fail(LAUNCHER_SOURCE, null, `launcher gate failed: ${e.message}`)
}

if (warnings.length > 0) {
  console.warn(`\n${warnings.length} warning(s):`)
  for (const w of warnings) console.warn(`  - ${w}`)
}

if (errors.length > 0) {
  console.error(`\n${errors.length} validation error(s):`)
  for (const e of errors) console.error(`  - ${e}`)
  process.exit(1)
}

const total = questionFileIds
console.log(`Validated ${total} question(s) across ${files.length} file(s) + ${launcherQuestions} launched-bank question(s) across ${launcherBanks} file(s). All checks passed.`)
