#!/usr/bin/env node
// Moves reviewed questions out of questions/pending/ into the shipped bank for
// their category — recent-news → questions/recent-news.json (en) /
// questions/fr-recent-news.json (fr), course-materials →
// questions/course-materials_en.json / questions/course-materials_fr.json —
// drops the unreviewed ones, deletes the emptied pending files, then runs the
// validator. A reviewed question whose category has no shipped bank is dropped
// with a warning. Run on the review branch before merging.
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const PENDING_DIR = join('questions', 'pending')
const BANKS = {
  'recent-news': { en: join('questions', 'recent-news.json'), fr: join('questions', 'fr-recent-news.json') },
  'course-materials': { en: join('questions', 'course-materials_en.json'), fr: join('questions', 'course-materials_fr.json') },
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

for (const file of readdirSync(PENDING_DIR).filter((f) => f.endsWith('.json'))) {
  const path = join(PENDING_DIR, file)
  for (const q of JSON.parse(readFileSync(path, 'utf8'))) {
    const dest = q.reviewed === true ? BANKS[q.category]?.[q.lang] : undefined
    if (dest) {
      bankFor(dest).push(q)
      promoted++
    } else {
      dropped++
      if (q.reviewed === true && !BANKS[q.category]) {
        console.log(`warning: no shipped bank for category ${JSON.stringify(q.category)} — dropped ${q.id}`)
      }
    }
  }
  rmSync(path)
}
if (readdirSync(PENDING_DIR).length === 0) rmSync(PENDING_DIR, { recursive: true })

for (const [path, questions] of banks) {
  if (questions.length > 0) writeFileSync(path, JSON.stringify(questions, null, 2) + '\n')
}
console.log(`Promoted ${promoted} reviewed question(s), dropped ${dropped} unreviewed.`)

execFileSync('node', ['scripts/validate-questions.mjs'], { stdio: 'inherit' })
