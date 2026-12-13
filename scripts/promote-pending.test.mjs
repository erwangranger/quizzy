#!/usr/bin/env node
// Regression harness for scripts/promote-pending.mjs. Runs the real script as
// a subprocess against throwaway sandbox trees, asserting the safety
// contract: a reviewed question with no shipped bank aborts pre-write, a
// pending file is deleted only when every question in it promoted, a
// validation failure never leaves a half-promoted tree, and malformed input
// changes nothing. Run with `npm run test:scripts` (node --test).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = join(fileURLToPath(import.meta.url), '..', '..')
const SCRIPT = join(repoRoot, 'scripts', 'promote-pending.mjs')

// Fixture texts must stay pairwise dissimilar: the validator's near-duplicate
// gate (jaccard >= 0.8, error when a pending-origin question is involved)
// runs over every sandbox universe. Give each fixture question its own text.
const question = (
  id,
  text,
  { category = 'music', lang = 'en', reviewed = true, incorrect = null, source_url = null } = {},
) => ({
  id,
  lang,
  category,
  difficulty: 1,
  question: text,
  correct_answer: 'Paris',
  incorrect_answers: incorrect ?? ['Lyon', 'Marseille', 'Nice', 'Toulouse'],
  explanation: 'The city on the Seine has been the capital since late antiquity.',
  source_url,
  as_of: null,
  origin: 'human',
  reviewed,
})

const LAUNCHER_TS =
  "const customQuizzes = [\n  { name: 'Test bank', file: 'test-bank.json' },\n]\nexport default customQuizzes\n"
const LAUNCHER_BANK = [
  question('publ-0001', 'A completely different launcher question about silent cinema history?', {
    category: 'entertainment',
    source_url: 'https://example.com/silent-cinema',
  }),
]

function makeSandbox({ bank = [], pending = {} } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'promote-pending-'))
  mkdirSync(join(dir, 'questions', 'pending'), { recursive: true })
  mkdirSync(join(dir, 'public'), { recursive: true })
  mkdirSync(join(dir, 'src'), { recursive: true })
  if (bank.length > 0)
    writeFileSync(join(dir, 'questions', 'general-knowledge_en.json'), JSON.stringify(bank, null, 2) + '\n')
  for (const [name, qs] of Object.entries(pending)) {
    writeFileSync(join(dir, 'questions', 'pending', name), JSON.stringify(qs, null, 2) + '\n')
  }
  writeFileSync(join(dir, 'src', 'shippedBanks.ts'), LAUNCHER_TS)
  writeFileSync(join(dir, 'public', 'test-bank.json'), JSON.stringify(LAUNCHER_BANK, null, 2) + '\n')
  return dir
}

const readJSON = (p) => JSON.parse(readFileSync(p, 'utf8'))

function runPromote(dir) {
  try {
    const stdout = execFileSync('node', [SCRIPT], { cwd: dir, encoding: 'utf8' })
    return { code: 0, stdout, stderr: '' }
  } catch (e) {
    return { code: e.status, stdout: e.stdout ?? '', stderr: e.stderr ?? '' }
  }
}

test('promotes reviewed GK questions into the shared bank and deletes fully-promoted files', () => {
  const dir = makeSandbox({
    bank: [question('musi-0001', 'Which instrument does a violinist play in a string quartet?')],
    pending: {
      'gk-music-en-b1.json': [
        question('musi-0002', 'How many strings does a standard classical guitar have?'),
        question('musi-0003', 'Which composer wrote the Moonlight Sonata?'),
      ],
    },
  })
  const r = runPromote(dir)
  assert.equal(r.code, 0, `expected exit 0, stderr: ${r.stderr}`)
  const bank = readJSON(join(dir, 'questions', 'general-knowledge_en.json'))
  assert.deepEqual(
    bank.map((q) => q.id),
    ['musi-0001', 'musi-0002', 'musi-0003'],
  )
  assert.equal(existsSync(join(dir, 'questions', 'pending')), false, 'empty pending dir is removed')
  assert.match(r.stdout, /Promoted 2 reviewed question\(s\), kept 0 unreviewed/)
  assert.match(r.stdout, /gk-music-en-b1\.json: 2\/2 promoted, file deleted/)
  rmSync(dir, { recursive: true, force: true })
})

test('aborts pre-write when a reviewed question has no shipped bank', () => {
  const pendingQs = [question('musi-0002', 'Which film score did Ennio Morricone compose in 1966?', { lang: 'de' })]
  const dir = makeSandbox({
    bank: [question('musi-0001', 'Which instrument does a violinist play in a string quartet?')],
    pending: { 'gk-music-en-b1.json': pendingQs },
  })
  const before = readFileSync(join(dir, 'questions', 'pending', 'gk-music-en-b1.json'), 'utf8')
  const r = runPromote(dir)
  assert.equal(r.code, 1)
  assert.match(r.stderr, /1 reviewed question\(s\) have no shipped bank/)
  assert.match(r.stderr, /\[musi-0002\]: category "music" lang "de"/)
  assert.equal(readJSON(join(dir, 'questions', 'general-knowledge_en.json')).length, 1, 'bank untouched')
  assert.equal(
    readFileSync(join(dir, 'questions', 'pending', 'gk-music-en-b1.json'), 'utf8'),
    before,
    'pending file untouched',
  )
  rmSync(dir, { recursive: true, force: true })
})

test('keeps a pending file with unreviewed leftovers and never re-promotes on a second run', () => {
  const dir = makeSandbox({
    bank: [question('musi-0001', 'Which instrument does a violinist play in a string quartet?')],
    pending: {
      'gk-music-en-b1.json': [
        question('musi-0002', 'How many strings does a standard classical guitar have?'),
        question('musi-0003', 'Which composer wrote the Moonlight Sonata?', { reviewed: false }),
      ],
    },
  })
  const first = runPromote(dir)
  assert.equal(first.code, 0, first.stderr)
  let bank = readJSON(join(dir, 'questions', 'general-knowledge_en.json'))
  assert.deepEqual(
    bank.map((q) => q.id),
    ['musi-0001', 'musi-0002'],
  )
  let leftover = readJSON(join(dir, 'questions', 'pending', 'gk-music-en-b1.json'))
  assert.deepEqual(
    leftover.map((q) => q.id),
    ['musi-0003'],
    'only the unreviewed question survives in pending',
  )
  assert.match(first.stdout, /1\/2 promoted, 1 kept in questions\/pending\//)

  const second = runPromote(dir)
  assert.equal(second.code, 0, second.stderr)
  bank = readJSON(join(dir, 'questions', 'general-knowledge_en.json'))
  assert.deepEqual(
    bank.map((q) => q.id),
    ['musi-0001', 'musi-0002'],
    're-run must not duplicate promoted questions',
  )
  leftover = readJSON(join(dir, 'questions', 'pending', 'gk-music-en-b1.json'))
  assert.deepEqual(
    leftover.map((q) => q.id),
    ['musi-0003'],
  )
  assert.match(second.stdout, /Promoted 0 reviewed question\(s\), kept 1 unreviewed/)
  rmSync(dir, { recursive: true, force: true })
})

test('malformed JSON aborts before any disk write', () => {
  const dir = makeSandbox({
    pending: {
      'gk-music-en-b1.json': [question('musi-0002', 'How many strings does a standard classical guitar have?')],
    },
  })
  writeFileSync(join(dir, 'questions', 'pending', 'gk-broken-en-b9.json'), '{not json')
  const goodBefore = readFileSync(join(dir, 'questions', 'pending', 'gk-music-en-b1.json'), 'utf8')
  const r = runPromote(dir)
  assert.equal(r.code, 1)
  assert.match(r.stderr, /gk-broken-en-b9\.json is not valid JSON/)
  assert.equal(existsSync(join(dir, 'questions', 'general-knowledge_en.json')), false, 'no bank file created')
  assert.equal(
    readFileSync(join(dir, 'questions', 'pending', 'gk-music-en-b1.json'), 'utf8'),
    goodBefore,
    'sibling pending file untouched',
  )
  assert.match(readdirSync(join(dir, 'questions', 'pending')).join(','), /gk-music-en-b1\.json/, 'nothing deleted')
  rmSync(dir, { recursive: true, force: true })
})

test('a promoted question duplicating a bank id aborts before any disk write', () => {
  const dir = makeSandbox({
    bank: [question('musi-0001', 'Which instrument does a violinist play in a string quartet?')],
    pending: {
      'gk-music-en-b1.json': [question('musi-0001', 'A different question with the same id about accordions?')],
    },
  })
  const before = readFileSync(join(dir, 'questions', 'pending', 'gk-music-en-b1.json'), 'utf8')
  const r = runPromote(dir)
  assert.equal(r.code, 1)
  assert.match(r.stderr, /duplicate id/)
  assert.match(r.stderr, /aborting before any disk write/)
  assert.equal(readJSON(join(dir, 'questions', 'general-knowledge_en.json')).length, 1, 'bank untouched')
  assert.equal(readFileSync(join(dir, 'questions', 'pending', 'gk-music-en-b1.json'), 'utf8'), before)
  rmSync(dir, { recursive: true, force: true })
})

test('a field-rule violation on a reviewed question aborts before any disk write', () => {
  const dir = makeSandbox({
    bank: [question('musi-0001', 'Which instrument does a violinist play in a string quartet?')],
    pending: {
      'gk-music-en-b1.json': [
        question('musi-0002', 'How many strings does a standard classical guitar have?', {
          incorrect: ['Lyon', 'Marseille', 'Nice'],
        }),
      ],
    },
  })
  const before = readFileSync(join(dir, 'questions', 'pending', 'gk-music-en-b1.json'), 'utf8')
  const r = runPromote(dir)
  assert.equal(r.code, 1)
  assert.match(r.stderr, /incorrect_answers must have exactly 4 items/)
  assert.equal(readJSON(join(dir, 'questions', 'general-knowledge_en.json')).length, 1, 'bank untouched')
  assert.equal(readFileSync(join(dir, 'questions', 'pending', 'gk-music-en-b1.json'), 'utf8'), before)
  rmSync(dir, { recursive: true, force: true })
})

test('duplicate distractors on a reviewed question abort before any disk write', () => {
  const dir = makeSandbox({
    bank: [question('musi-0001', 'Which instrument does a violinist play in a string quartet?')],
    pending: {
      'gk-music-en-b1.json': [
        question('musi-0002', 'How many strings does a standard classical guitar have?', {
          incorrect: ['Lyon', 'Lyon', 'Nice', 'Toulouse'],
        }),
      ],
    },
  })
  const before = readFileSync(join(dir, 'questions', 'pending', 'gk-music-en-b1.json'), 'utf8')
  const r = runPromote(dir)
  assert.equal(r.code, 1)
  assert.match(r.stderr, /incorrect_answers must be 4 distinct values/)
  assert.equal(readJSON(join(dir, 'questions', 'general-knowledge_en.json')).length, 1, 'bank untouched')
  assert.equal(readFileSync(join(dir, 'questions', 'pending', 'gk-music-en-b1.json'), 'utf8'), before)
  rmSync(dir, { recursive: true, force: true })
})

test('a near-duplicate of a shipped bank question blocks promotion pre-write', () => {
  const dir = makeSandbox({
    bank: [question('musi-0001', 'In which city is the Eiffel Tower located?')],
    pending: {
      'gk-music-en-b1.json': [question('musi-0002', 'In which city is the famous Eiffel Tower located today?')],
    },
  })
  const before = readFileSync(join(dir, 'questions', 'pending', 'gk-music-en-b1.json'), 'utf8')
  const r = runPromote(dir)
  assert.equal(r.code, 1)
  assert.match(r.stderr, /near-duplicate of \[musi-0001\]/)
  assert.equal(readJSON(join(dir, 'questions', 'general-knowledge_en.json')).length, 1, 'bank untouched')
  assert.equal(readFileSync(join(dir, 'questions', 'pending', 'gk-music-en-b1.json'), 'utf8'), before)
  rmSync(dir, { recursive: true, force: true })
})

test('a file where nothing promotes survives untouched', () => {
  const pendingQs = [
    question('musi-0002', 'How many strings does a standard classical guitar have?', { reviewed: false }),
    question('musi-0003', 'Which composer wrote the Moonlight Sonata?', { reviewed: false }),
  ]
  const dir = makeSandbox({ pending: { 'gk-music-en-b1.json': pendingQs } })
  const before = readFileSync(join(dir, 'questions', 'pending', 'gk-music-en-b1.json'), 'utf8')
  const r = runPromote(dir)
  assert.equal(r.code, 0, r.stderr)
  assert.match(r.stdout, /Promoted 0 reviewed question\(s\), kept 2 unreviewed/)
  assert.equal(existsSync(join(dir, 'questions', 'general-knowledge_en.json')), false, 'no bank file created')
  assert.equal(readFileSync(join(dir, 'questions', 'pending', 'gk-music-en-b1.json'), 'utf8'), before)
  rmSync(dir, { recursive: true, force: true })
})
