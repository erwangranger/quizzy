#!/usr/bin/env node
// Moves reviewed questions out of questions/pending/ into the shipped bank for
// their category — recent-news → questions/recent-news.json (en) /
// questions/fr-recent-news.json (fr), course-materials →
// questions/course-materials_en.json / questions/course-materials_fr.json, and
// the nine general-knowledge categories → questions/general-knowledge_{en,fr}.json —
// drops the unreviewed ones, deletes the emptied pending files, then runs the
// validator. A reviewed question whose category and lang have no shipped bank
// is dropped with a warning. Run on the review branch before merging.
//
// Crash safety: every pending file is parsed and distributed into memory
// BEFORE anything is written or deleted (flush-then-delete). A malformed JSON
// file aborts the whole run while questions/pending/ and the bank files are
// still untouched, so a mid-run crash can never lose promoted questions.
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const PENDING_DIR = join('questions', 'pending')
const BANKS = {
  'recent-news': { en: join('questions', 'recent-news.json'), fr: join('questions', 'fr-recent-news.json') },
  'course-materials': { en: join('questions', 'course-materials_en.json'), fr: join('questions', 'course-materials_fr.json') },
  'music': { en: join('questions', 'general-knowledge_en.json'), fr: join('questions', 'general-knowledge_fr.json') },
  'food-drink': { en: join('questions', 'general-knowledge_en.json'), fr: join('questions', 'general-knowledge_fr.json') },
  'technology': { en: join('questions', 'general-knowledge_en.json'), fr: join('questions', 'general-knowledge_fr.json') },
  'science': { en: join('questions', 'general-knowledge_en.json'), fr: join('questions', 'general-knowledge_fr.json') },
  'arts-literature': { en: join('questions', 'general-knowledge_en.json'), fr: join('questions', 'general-knowledge_fr.json') },
  'entertainment': { en: join('questions', 'general-knowledge_en.json'), fr: join('questions', 'general-knowledge_fr.json') },
  'sports-leisure': { en: join('questions', 'general-knowledge_en.json'), fr: join('questions', 'general-knowledge_fr.json') },
  'geography': { en: join('questions', 'general-knowledge_en.json'), fr: join('questions', 'general-knowledge_fr.json') },
  'history': { en: join('questions', 'general-knowledge_en.json'), fr: join('questions', 'general-knowledge_fr.json') },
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

let promoted = 0
let dropped = 0

// Pass 1 — parse and distribute every pending file into memory. Nothing on
// disk changes here: a malformed file aborts the run with all data intact.
const pendingFiles = readdirSync(PENDING_DIR).filter((f) => f.endsWith('.json'))
for (const file of pendingFiles) {
  const path = join(PENDING_DIR, file)
  for (const q of JSON.parse(readFileSync(path, 'utf8'))) {
    const dest = q.reviewed === true ? BANKS[q.category]?.[q.lang] : undefined
    if (dest) {
      bankFor(dest).push(q)
      promoted++
    } else {
      dropped++
      // Warn for every dropped reviewed question, not just unknown
      // categories: a valid category with a bad lang also lands here.
      if (q.reviewed === true) {
        console.log(`warning: no shipped bank for category ${JSON.stringify(q.category)} lang ${JSON.stringify(q.lang)} — dropped ${q.id}`)
      }
    }
  }
}

// Pass 2 — flush the banks to disk first.
for (const [path, questions] of banks) {
  if (questions.length > 0) writeFileSync(path, JSON.stringify(questions, null, 2) + '\n')
}

// Pass 3 — only now delete the pending files.
for (const file of pendingFiles) rmSync(join(PENDING_DIR, file))
if (readdirSync(PENDING_DIR).length === 0) rmSync(PENDING_DIR, { recursive: true })

console.log(`Promoted ${promoted} reviewed question(s), dropped ${dropped} unreviewed.`)

execFileSync('node', ['scripts/validate-questions.mjs'], { stdio: 'inherit' })
