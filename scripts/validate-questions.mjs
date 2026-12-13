#!/usr/bin/env node
// Validates every questions/*.json file against the section-5 data model:
// field rules, ID uniqueness and duplicate question text. Exits non-zero on
// any error. Also covers questions/pending/ (generated, not yet reviewed) and
// flags near-duplicate question text: a warning between shipped banks, an
// error when a pending question is involved. Zero-dependency (Node builtins
// only) so CI needs nothing extra.
//
// The rules themselves live in scripts/question-validation.mjs so
// promote-pending.mjs can apply them to the in-memory post-promotion state
// before any disk write. This file is the CLI wrapper: it discovers and
// parses the files, runs the shared validation plus the launcher gate, and
// turns the result into exit codes.
//
// Also gates the launcher's shipped banks (src/shippedBanks.ts, the shared
// customQuizzes list rendered by both About.vue and the Starter): every
// launched bank must pass the shipped-bank gate, and every bank in
// public/ must be launched (see docs/BACKLOG.md, "Decisions to keep").
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { gateLauncherBanks, validateQuestionFiles } from './question-validation.mjs'

const QUESTIONS_DIR = 'questions'
const PENDING_DIR = join(QUESTIONS_DIR, 'pending')

const jsonFiles = (dir) =>
  readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => join(dir, f))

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

// Parse errors are collected separately: a file that fails to parse
// contributes no questions but the rest of the tree is still validated.
const parseErrors = []
const entries = []
for (const path of files) {
  let data
  try {
    data = JSON.parse(readFileSync(path, 'utf8'))
  } catch (e) {
    parseErrors.push(`${path}: invalid JSON: ${e.message}`)
    continue
  }
  if (!Array.isArray(data)) {
    parseErrors.push(`${path}: file must be an array of question objects`)
    continue
  }
  entries.push({ path, questions: data, pending: path.startsWith(PENDING_DIR + '/') })
}

const { errors, warnings, seenIds, seenTexts, questionCount } = validateQuestionFiles(entries)

errors.unshift(...parseErrors)

const { launcherBanks, launcherQuestions } = gateLauncherBanks({
  seenIds,
  seenTexts,
  fail: (file, id, msg) => errors.push(`${file}${id ? ` [${id}]` : ''}: ${msg}`),
  log: (msg) => console.log(msg),
})

if (warnings.length > 0) {
  console.warn(`\n${warnings.length} warning(s):`)
  for (const w of warnings) console.warn(`  - ${w}`)
}

if (errors.length > 0) {
  console.error(`\n${errors.length} validation error(s):`)
  for (const e of errors) console.error(`  - ${e}`)
  process.exit(1)
}

console.log(`Validated ${questionCount} question(s) across ${files.length} file(s) + ${launcherQuestions} launched-bank question(s) across ${launcherBanks} file(s). All checks passed.`)
