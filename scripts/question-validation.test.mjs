#!/usr/bin/env node
// Unit tests for the shared ruleset in scripts/question-validation.mjs — the
// module both data gates run on (validate-questions.mjs over the tree,
// promote-pending.mjs over the pre-write in-memory state). These pin the
// rules directly, per rule, instead of only through the CLI subprocesses:
//  - the near-duplicate threshold (jaccard exactly at 0.8 flags, below does
//    not) and its severity boundary (warning between shipped banks, error as
//    soon as a pending-origin question is involved)
//  - the id rules (human/claude formats, the news- reservation)
//  - the recent-news requirements (source_url, as_of, date anchor)
//  - the per-question field rules and the launcher-bank gate
//  - the template schemas (fact-schema registry match/non-match, per
//    language) and the template budget gate (cell budget boundary, new-cell
//    default, budgets-object contract, golden pass over the real bank)
// Run with `npm run test:scripts` (node --test). Companion to
// scripts/promote-pending.test.mjs, which drives the promote CLI end to end.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gateLauncherBanks, matchTemplateSchema, validateQuestionFiles } from './question-validation.mjs'

// One valid base question; tests override exactly the field under test so a
// rule change surfaces as a failure in that rule's own test. Fixture texts
// are topically unrelated on purpose: the near-duplicate scan runs over the
// whole universe each call builds, so accidental similarity would flip
// unrelated assertions.
const question = (id, text, overrides = {}) => ({
  id,
  lang: 'en',
  category: 'music',
  difficulty: 1,
  question: text,
  correct_answer: 'Paris',
  incorrect_answers: ['Lyon', 'Marseille', 'Nice', 'Toulouse'],
  explanation: 'The city on the Seine has been the French capital since late antiquity.',
  source_url: null,
  as_of: null,
  origin: 'human',
  reviewed: true,
  ...overrides,
})

const entry = (path, questions, pending = false) => ({ path, questions, pending })

// Two texts whose normalized token sets sit EXACTLY on the near-duplicate
// boundary: |A| = 5, |B| = 4, 4 shared tokens → jaccard = 4/5 = 0.8. Adding
// one more differing token drops it to 4/6 ≈ 0.67. Keeping both in the file
// below gives every other test an obviously-dissimilar pair to reuse.
const AT_THRESHOLD_A = 'one two three four five'
const AT_THRESHOLD_B = 'one two three four'
const BELOW_THRESHOLD_B = 'one two three four six'
// The nearest jaccard BELOW the threshold that integer token counts allow
// near this size: |A| = |B| = 17, 15 shared → 15/19 ≈ 0.79. A threshold
// tweak into (0.79, 0.8) is unobservable to fixtures, but any realistic
// relax-tighten (0.7, 0.75, 0.85, 0.9) flips one of the three pairs below.
const NEAR_THRESHOLD_A =
  'a baker who traveled across every coastal town in Brittany selling fresh bread and cheese weekly there'
const NEAR_THRESHOLD_B =
  'a baker who traveled across every coastal town in Brittany selling fresh bread and cheese yearly here'

const count = (list, re) => list.filter((m) => re.test(m)).length

test('near-duplicate threshold: a pair at exactly jaccard 0.8 flags, one below it does not', () => {
  // 0.8 exactly: flagged (the gate is score < NEAR_DUPLICATE → skip).
  const at = validateQuestionFiles([
    entry('questions/a.json', [question('musi-0001', AT_THRESHOLD_A), question('musi-0002', AT_THRESHOLD_B)]),
  ])
  assert.equal(at.errors.length, 0, at.errors.join('; '))
  assert.equal(at.warnings.length, 1)
  assert.match(
    at.warnings[0],
    /questions\/a\.json \[musi-0002\]: near-duplicate of \[musi-0001\] in questions\/a\.json \(similarity 0\.80\)/,
  )

  // One differing token more: 0.67, silently fine.
  const below = validateQuestionFiles([
    entry('questions/a.json', [question('musi-0001', AT_THRESHOLD_A), question('musi-0002', BELOW_THRESHOLD_B)]),
  ])
  assert.equal(below.errors.length, 0)
  assert.equal(below.warnings.length, 0)

  // Just under the threshold (15/19 ≈ 0.79): still fine. This is the pair
  // that fails when NEAR_DUPLICATE is relaxed to 0.7 or 0.75.
  const near = validateQuestionFiles([
    entry('questions/a.json', [question('musi-0001', NEAR_THRESHOLD_A), question('musi-0002', NEAR_THRESHOLD_B)]),
  ])
  assert.equal(near.errors.length, 0)
  assert.equal(near.warnings.length, 0)
})

test('near-duplicate severity: warning between shipped banks, error once a pending question is involved', () => {
  const texts = () => [question('musi-0001', AT_THRESHOLD_A), question('musi-0002', AT_THRESHOLD_B)]

  // Identical texts, identical similarity — only the pending flag differs.
  const shipped = validateQuestionFiles([
    entry('questions/a.json', [texts()[0]]),
    entry('questions/b.json', [texts()[1]]),
  ])
  assert.equal(shipped.errors.length, 0)
  assert.equal(shipped.warnings.length, 1)

  const staged = validateQuestionFiles([
    entry('questions/a.json', [texts()[0]]),
    entry('questions/pending/b.json', [texts()[1]], true),
  ])
  assert.equal(staged.errors.length, 1)
  assert.equal(staged.warnings.length, 0)
  assert.match(staged.errors[0], /questions\/pending\/b\.json \[musi-0002\]: near-duplicate of \[musi-0001\]/)

  // Order in the universe must not matter for the escalation.
  const stagedFirst = validateQuestionFiles([
    entry('questions/pending/b.json', [texts()[1]], true),
    entry('questions/a.json', [texts()[0]]),
  ])
  assert.equal(stagedFirst.errors.length, 1)
  assert.equal(stagedFirst.warnings.length, 0)
})

test('near-duplicate scan is per-language: the same pair in different languages passes', () => {
  const r = validateQuestionFiles([
    entry('questions/a.json', [
      question('musi-0001', AT_THRESHOLD_A, { lang: 'en' }),
      question('musi-0002', AT_THRESHOLD_B, { lang: 'fr' }),
    ]),
  ])
  assert.equal(r.errors.length, 0)
  assert.equal(r.warnings.length, 0)
})

test('punctuation-only question text does not NaN the near-duplicate scan', () => {
  // Both texts trim non-empty but tokenize to empty sets; 0/0 must read as
  // "no similarity", not NaN (which compared false and flagged the pair).
  const r = validateQuestionFiles([
    entry('questions/a.json', [question('musi-0001', '???'), question('musi-0002', '!!!')]),
  ])
  assert.equal(r.errors.length, 0)
  assert.equal(r.warnings.length, 0)
})

test('duplicate question text is an error across entries, case-insensitive', () => {
  const r = validateQuestionFiles([
    entry('questions/a.json', [question('musi-0001', 'In which city is the Eiffel Tower located?')]),
    entry('questions/b.json', [question('musi-0002', 'in which city is the Eiffel Tower located?')]),
  ])
  assert.equal(r.errors.length, 1)
  assert.match(r.errors[0], /questions\/b\.json \[musi-0002\]: duplicate question text \(also musi-0001\)/)
})

test('human ids must match <category-prefix>-<4 digits>', () => {
  const r = validateQuestionFiles([
    entry('questions/a.json', [
      question('musi-0001', 'How many strings does a standard classical guitar have?'),
      question('musi-01', 'Which composer wrote the Moonlight Sonata?'),
      question('MUSI-0002', 'Which family does the oboe belong to?'),
      question('musi-00012', 'Which instrument has forty-seven strings and seven pedals?'),
    ]),
  ])
  assert.equal(count(r.errors, /human id must match/), 3)
  assert.equal(r.errors.length, 3, r.errors.join('; '))
})

test('claude ids accept news-YYYYMMDD-nn and category ids, reject malformed news ids', () => {
  const ok = validateQuestionFiles([
    entry('questions/a.json', [
      question('news-20261207-01', 'In November 2026, which lab released the largest open model?', {
        origin: 'claude',
        source_url: 'https://example.com/a',
        as_of: '2026-11-30',
        category: 'recent-news',
      }),
      question('musi-0002', 'Which composer wrote the Moonlight Sonata?', { origin: 'claude' }),
    ]),
  ])
  assert.equal(ok.errors.length, 0, ok.errors.join('; '))

  const bad = validateQuestionFiles([
    entry('questions/a.json', [
      question('news-2026127-01', 'Which film did the studio restore in 2026?', { origin: 'claude' }),
      question('news-20261207-1', 'Which orchestra premiered the symphony in 2026?', { origin: 'claude' }),
    ]),
  ])
  assert.equal(count(bad.errors, /claude id must match/), 2)
  assert.equal(bad.errors.length, 2, bad.errors.join('; '))
})

test('news- ids are reserved for claude-origin questions', () => {
  const r = validateQuestionFiles([
    entry('questions/a.json', [
      question('news-20261207-01', 'Which film did the studio restore in 2026?', { origin: 'human' }),
    ]),
  ])
  // Both the human format rule and the reservation fire for this id.
  assert.equal(r.errors.length, 2, r.errors.join('; '))
  assert.match(r.errors[0], /human id must match/)
  assert.match(r.errors[1], /news- ids are reserved for claude-origin questions/)
})

test('duplicate ids across entries are errors naming the other file', () => {
  const r = validateQuestionFiles([
    entry('questions/a.json', [question('musi-0001', 'How many strings does a standard classical guitar have?')]),
    entry('questions/b.json', [question('musi-0001', 'Which composer wrote the Moonlight Sonata?')]),
  ])
  assert.equal(r.errors.length, 1)
  assert.match(r.errors[0], /duplicate id \(also in questions\/a\.json\)/)
})

test('field rules: lang, category and difficulty are pinned to the data model', () => {
  const r = validateQuestionFiles([
    entry('questions/a.json', [
      question('musi-0001', 'Which river flows through Vienna?', { lang: 'de' }),
      question('musi-0002', 'Which river flows through Budapest?', { category: 'sports' }),
      question('musi-0003', 'Which river flows through Prague?', { difficulty: 4 }),
      question('musi-0004', 'Which river flows through Paris?', { difficulty: '2' }),
    ]),
  ])
  assert.equal(r.errors.length, 4, r.errors.join('; '))
  assert.match(r.errors[0], /lang must be "en" or "fr", got "de"/)
  assert.match(r.errors[1], /category must be one of/)
  assert.match(r.errors[2], /difficulty must be 1, 2 or 3, got 4/)
  assert.match(r.errors[3], /difficulty must be 1, 2 or 3, got "2"/)
})

test('incorrect_answers: exactly 4, pairwise distinct, never equal to the correct answer', () => {
  const r = validateQuestionFiles([
    entry('questions/a.json', [
      question('musi-0001', 'How many strings does a standard classical guitar have?', {
        incorrect_answers: ['Lyon', 'Marseille', 'Nice'],
      }),
      question('musi-0002', 'Which composer wrote the Moonlight Sonata?', {
        incorrect_answers: ['Lyon', 'Lyon', 'Nice', 'Toulouse'],
      }),
      question('musi-0003', 'Which museum hangs the Mona Lisa?', {
        incorrect_answers: ['Paris', 'Nice', 'Toulouse', 'Lyon'],
      }),
      question('musi-0004', 'Which river flows through Prague?', {
        incorrect_answers: [42, 'Nice', 'Toulouse', 'Lyon'],
      }),
    ]),
  ])
  assert.equal(r.errors.length, 4, r.errors.join('; '))
  assert.match(r.errors[0], /incorrect_answers must have exactly 4 items/)
  assert.match(r.errors[1], /incorrect_answers must be 4 distinct values \(found 3 distinct after trim\)/)
  assert.match(r.errors[2], /incorrect answer equals correct answer: "Paris"/)
  assert.match(r.errors[3], /incorrect_answers items must be non-empty strings/)
})

test('question text must be plain text: HTML entities are rejected', () => {
  const r = validateQuestionFiles([
    entry('questions/a.json', [
      question('musi-0001', 'Which painter created &#8220;The Scream&#8221;?'),
      question('musi-0002', 'Which band recorded &amp; then disbanded?'),
    ]),
  ])
  assert.equal(count(r.errors, /must be plain text without HTML entities/), 2)
  assert.equal(r.errors.length, 2, r.errors.join('; '))
})

test('explanation rules: 400-char cap, 1-3 sentences, abbreviations stay inside sentences, restatements rejected', () => {
  const r = validateQuestionFiles([
    entry('questions/a.json', [
      question('musi-0001', 'How many strings does a standard classical guitar have?', {
        explanation: 'x'.repeat(401),
      }),
      question('musi-0002', 'Which composer wrote the Moonlight Sonata?', { explanation: 'One. Two. Three. Four.' }),
      question('musi-0003', 'Which studio released the Cabinet of Dr. Caligari?', {
        explanation: 'The Cabinet of Dr. Caligari was directed by Robert Wiene and premiered in Berlin in 1920.',
      }),
      question('musi-0004', 'Which instrument has forty-seven strings and seven pedals?', {
        explanation: 'One. Two. Three.',
      }),
      question('musi-0005', 'Which museum hangs the Mona Lisa?', { explanation: 'Paris', correct_answer: 'Paris' }),
      question('musi-0006', 'Which river flows through Vienna?', {
        explanation: 'Paris is the city on the Seine that France made its capital.',
        correct_answer: 'Paris',
      }),
    ]),
  ])
  assert.equal(r.errors.length, 3, r.errors.join('; '))
  assert.match(r.errors[0], /explanation exceeds 400 characters \(401\)/)
  assert.match(r.errors[1], /explanation must be 1-3 sentences, found 4/)
  assert.match(r.errors[2], /explanation looks like a pure restatement of the answer/)
})

test('recent-news questions require a non-null source_url, an as_of and a month-year date anchor', () => {
  const bad = validateQuestionFiles([
    entry('questions/a.json', [
      question('rece-0001', 'Which vendor shipped the largest open model this quarter?', { category: 'recent-news' }),
    ]),
  ])
  assert.equal(bad.errors.length, 3, bad.errors.join('; '))
  assert.match(bad.errors[0], /recent-news questions require a non-null source_url/)
  assert.match(bad.errors[1], /recent-news questions require as_of/)
  assert.match(bad.errors[2], /recent-news question text must be date-anchored/)

  const ok = validateQuestionFiles([
    entry('questions/a.json', [
      question('rece-0002', 'In November 2026, which lab released the largest open model?', {
        category: 'recent-news',
        source_url: 'https://example.com/a',
        as_of: '2026-11-30',
      }),
      question('rece-0003', 'En décembre 2026, quel laboratoire a publié le plus grand modèle ouvert ?', {
        category: 'recent-news',
        lang: 'fr',
        source_url: 'https://example.com/b',
        as_of: '2026-12-05',
      }),
    ]),
  ])
  assert.equal(ok.errors.length, 0, ok.errors.join('; '))
})

test('source_url and as_of: http(s) URL and ISO date, or explicit null; an absent key is an error', () => {
  const r = validateQuestionFiles([
    entry('questions/a.json', [
      question('musi-0001', 'Which river flows through Vienna?', { source_url: 'ftp://example.com/a' }),
      question('musi-0002', 'Which river flows through Budapest?', { as_of: 'Dec 2026' }),
      question('musi-0003', 'Which river flows through Prague?', { source_url: undefined }),
    ]),
  ])
  assert.equal(r.errors.length, 3, r.errors.join('; '))
  assert.match(r.errors[0], /source_url must be an http\(s\) URL or null/)
  assert.match(r.errors[1], /as_of must be an ISO date \(YYYY-MM-DD\) or null/)
  assert.match(r.errors[2], /source_url must be an http\(s\) URL or null/)
})

test('origin must be human or claude; reviewed must be a boolean', () => {
  const r = validateQuestionFiles([
    entry('questions/a.json', [
      question('musi-0001', 'Which river flows through Vienna?', { origin: 'ai' }),
      question('musi-0002', 'Which river flows through Budapest?', { reviewed: 'yes' }),
    ]),
  ])
  assert.equal(r.errors.length, 2, r.errors.join('; '))
  assert.match(r.errors[0], /origin must be "human" or "claude", got "ai"/)
  assert.match(r.errors[1], /reviewed must be a boolean/)
})

test('returns questionCount and the shared id/text maps so callers can extend uniqueness', () => {
  const r = validateQuestionFiles([
    entry('questions/a.json', [
      question('musi-0001', 'How many strings does a standard classical guitar have?'),
      question('musi-0002', 'Which composer wrote the Moonlight Sonata?'),
    ]),
    entry('questions/b.json', [question('geo-0001', 'Which river flows through Vienna?')]),
  ])
  assert.equal(r.questionCount, 3)
  assert.equal(r.seenIds.size, 3)
  assert.equal(r.seenIds.get('musi-0001'), 'questions/a.json')
  assert.equal(r.seenIds.get('geo-0001'), 'questions/b.json')
  assert.equal(r.seenTexts.size, 3)
  assert.equal(r.seenTexts.get('how many strings does a standard classical guitar have?'), 'musi-0001')
})

// gateLauncherBanks resolves src/shippedBanks.ts and public/ against the
// process cwd; each test runs it inside a throwaway sandbox tree and chdirs
// back in a finally. Tests in one node:test file run sequentially, so the
// cwd swap cannot race.
const repoCwd = process.cwd()

const LAUNCHER_TS = (lines) =>
  `const customQuizzes = [\n${lines.map((l) => `  ${l},`).join('\n')}\n]\nexport default customQuizzes\n`

function makeLauncherSandbox({ launched, banks }) {
  const dir = mkdtempSync(join(tmpdir(), 'launcher-gate-'))
  mkdirSync(join(dir, 'src'), { recursive: true })
  mkdirSync(join(dir, 'public'), { recursive: true })
  writeFileSync(join(dir, 'src', 'shippedBanks.ts'), LAUNCHER_TS(launched))
  for (const [name, qs] of Object.entries(banks)) {
    writeFileSync(join(dir, 'public', name), JSON.stringify(qs, null, 2) + '\n')
  }
  return dir
}

function runLauncherGate(dir, { seenIds = new Map(), seenTexts = new Map() } = {}) {
  const errors = []
  const logs = []
  process.chdir(dir)
  try {
    const result = gateLauncherBanks({
      seenIds,
      seenTexts,
      fail: (file, id, msg) => errors.push(`${file}${id ? ` [${id}]` : ''}: ${msg}`),
      log: (msg) => logs.push(msg),
    })
    return { ...result, errors, logs }
  } finally {
    process.chdir(repoCwd)
    rmSync(dir, { recursive: true, force: true })
  }
}

test('launcher gate: banks in public/ must be launched, launched banks must exist', () => {
  const bank = [
    question('publ-0001', 'A launcher question about silent cinema history?', {
      source_url: 'https://example.com/silent-cinema',
    }),
  ]
  const dir = makeLauncherSandbox({
    launched: ["{ name: 'Test bank', file: 'test-bank.json' }", "{ name: 'Ghost', file: 'ghost-bank.json' }"],
    banks: { 'test-bank.json': bank, 'orphan-bank.json': bank },
  })
  const r = runLauncherGate(dir)
  assert.equal(r.launcherBanks, 1)
  assert.equal(r.launcherQuestions, 1)
  assert.equal(r.errors.length, 2, r.errors.join('; '))
  assert.match(r.errors[0], /ghost-bank\.json: listed in the launcher but missing from public\//)
  assert.match(r.errors[1], /orphan-bank\.json: shipped in public\/ but not launched in About\.vue/)
})

test('launcher gate: source-exempt banks contribute texts but not ids', () => {
  // The logic bank ships an id that already exists in the questions pool and
  // a text that duplicates a pool question: the id must pass (exempt banks
  // feed seenTexts only), the text must fail through the shared map.
  const poolQuestion = question('musi-0001', 'Which instrument does a violinist play in a string quartet?')
  const seenIds = new Map([['musi-0001', 'questions/a.json']])
  const seenTexts = new Map([[poolQuestion.question.trim().toLowerCase(), 'musi-0001']])
  const dir = makeLauncherSandbox({
    launched: ["{ name: 'Logic', file: 'logic-bank_en.json' }"],
    banks: {
      'logic-bank_en.json': [question('musi-0001', poolQuestion.question, { source_url: null, origin: 'original' })],
    },
  })
  const r = runLauncherGate(dir, { seenIds, seenTexts })
  assert.equal(r.launcherBanks, 1)
  assert.equal(r.errors.length, 1, r.errors.join('; '))
  assert.match(r.errors[0], /duplicate question text \(also musi-0001\)/)
  assert.ok(r.logs.some((l) => l.includes('(ids exempt)')))
})

test('launcher gate: logic banks are not source-exempt; unmarked items fail', () => {
  const dir = makeLauncherSandbox({
    launched: ["{ name: 'Logic', file: 'logic-bank_en.json' }"],
    banks: {
      'logic-bank_en.json': [
        question('logic-0001', 'Which card must be turned over to test the rule?', { source_url: null }),
      ],
    },
  })
  const r = runLauncherGate(dir)
  assert.equal(r.errors.length, 1, r.errors.join('; '))
  assert.match(
    r.errors[0],
    /logic-bank_en\.json \[logic-0001\]: source_url must be an absolute http\(s\) URL, got null/,
  )
})

test('launcher gate: an item with origin "original" and no source_url passes', () => {
  const dir = makeLauncherSandbox({
    launched: ["{ name: 'Test bank', file: 'test-bank.json' }"],
    banks: {
      'test-bank.json': [
        question('musi-0001', 'Which river flows through Vienna?', { origin: 'original', source_url: null }),
      ],
    },
  })
  const r = runLauncherGate(dir)
  assert.equal(r.launcherQuestions, 1)
  assert.equal(r.errors.length, 0, r.errors.join('; '))
})

test('launcher gate: an item with neither origin "original" nor source_url fails', () => {
  const dir = makeLauncherSandbox({
    launched: ["{ name: 'Test bank', file: 'test-bank.json' }"],
    banks: {
      'test-bank.json': [
        question('musi-0001', 'Which river flows through Vienna?', { origin: 'human', source_url: null }),
      ],
    },
  })
  const r = runLauncherGate(dir)
  assert.equal(r.errors.length, 1, r.errors.join('; '))
  assert.match(r.errors[0], /test-bank\.json \[musi-0001\]: source_url must be an absolute http\(s\) URL, got null/)
})

test('launcher gate: an item with a source_url passes', () => {
  const dir = makeLauncherSandbox({
    launched: ["{ name: 'Test bank', file: 'test-bank.json' }"],
    banks: {
      'test-bank.json': [
        question('musi-0001', 'Which river flows through Vienna?', { source_url: 'https://example.com/vienna' }),
      ],
    },
  })
  const r = runLauncherGate(dir)
  assert.equal(r.errors.length, 0, r.errors.join('; '))
})

test('launcher gate: fully-exempt banks are skipped without field gating', () => {
  const dir = makeLauncherSandbox({
    launched: ["{ name: 'Demo', file: 'demo-bank.json' }"],
    banks: { 'demo-bank.json': [{ id: 'demo-1', question: 'not even a real question shape' }] },
  })
  const r = runLauncherGate(dir)
  assert.equal(r.launcherBanks, 0)
  assert.equal(r.errors.length, 0, r.errors.join('; '))
  assert.ok(r.logs.some((l) => l.includes('demo-bank.json: skipped')))
})

// ---------------------------------------------------------------------------
// Template schemas and the template budget gate. The registry is the module's
// TEMPLATE_SCHEMAS; the budgets file (scripts/template-budgets.json) is
// generated by scripts/template-census.mjs. Budget fixtures below are
// pairwise-dissimilar by the module's own tokenizer math (verified: worst
// pair 5/7 ≈ 0.71, under the 0.8 near-duplicate threshold), so the
// near-duplicate scan cannot pollute the budget assertions.
// ---------------------------------------------------------------------------

test('template schemas: each registered schema matches its family and rejects bait texts', () => {
  const cases = [
    {
      schema: 'capital-of',
      // Both directions are the same fact schema: asking for the capital,
      // and asking which country a capital belongs to.
      match: {
        en: ['What is the capital of Peru?', 'Lima is the capital of which country?'],
        fr: ['Quelle est la capitale du Pérou ?', 'Lima est la capitale de quel pays ?'],
      },
      nonMatch: [
        ['en', 'Baghdad, the capital of Iraq, sits on the banks of which river?'],
        ['en', 'In which year did Byzantium become the capital of the empire?'],
        ['fr', 'Quelle est la capitale la plus froide du monde ?'],
        ['fr', 'Quelle capitale nationale se trouve sur les deux rives du Dniepr ?'],
      ],
    },
    {
      schema: 'river-through-place',
      match: {
        en: ['Which river flows through Vienna?', 'Vienna sits on the banks of which river?'],
        fr: [
          'Quelle rivière traverse Montréal ?',
          "Quel fleuve d'Europe centrale coule à travers ou au bord des capitales Vienne et Budapest ?",
        ],
      },
      nonMatch: [
        ['en', 'Which river carries more water than any other?'],
        ['en', 'During a hot summer, the stench of which river forced Parliament to relocate?'],
        ['fr', 'Durant l’été 1858, la puanteur de quel fleuve poussa le Parlement de Londres à déménager ?'],
      ],
    },
    {
      schema: 'longest-river',
      match: {
        en: [
          'Which river is the longest in Europe?',
          'Which is the longest river in Asia?',
          'Which river, the longest in Poland, flows through Warsaw?',
        ],
        fr: ["Quel est le plus long fleuve d'Afrique ?", 'Quel fleuve est le plus long du Royaume-Uni ?'],
      },
      nonMatch: [
        ['en', 'Which country has the longest coastline in the world?'],
        ['en', 'Which mountain range is the longest continental range in the world?'],
        ['fr', 'Quelle est la plus longue chaîne de montagnes du monde ?'],
        ['fr', 'Entre quels pays se trouve la plus longue frontière du monde ?'],
      ],
    },
    {
      schema: 'element-symbol',
      match: {
        en: [
          'Which chemical element has the symbol N?',
          'Potassium carries which one-letter chemical symbol?',
          'Which chemical symbol stands for gold?',
        ],
        fr: [
          'Quel élément chimique a pour symbole N ?',
          'Le potassium porte quel symbole chimique à une seule lettre ?',
          'Quel symbole chimique désigne l’or ?',
        ],
      },
      nonMatch: [
        ['en', 'Which element is named after the sun god?'],
        ['en', 'Which element makes up most of the atmosphere?'],
        ['fr', 'Quel élément chimique représente environ 46 pour cent de la croûte terrestre ?'],
        ['fr', 'Quel plat de poisson cru est un symbole de la cuisine péruvienne ?'],
      ],
    },
    {
      schema: 'keys-of-instrument',
      match: {
        en: [
          'How many keys does a standard modern piano have?',
          'How many strings does a standard modern guitar have?',
          'A standard violin has how many strings?',
        ],
        fr: [
          'Combien de cordes compte une guitare moderne standard ?',
          'Combien de touches compte un piano moderne standard ?',
        ],
      },
      nonMatch: [
        // The Venus flytrap "touches" and the bare how-many form must not
        // fire: the schema is the instrument fact, not the question form.
        ['en', 'How many touches of its trigger hairs does a Venus flytrap need before it snaps shut?'],
        ['en', 'How many symphonies did Beethoven write?'],
        ['fr', 'Combien de touches de ses poils pièges une dionée attrape-t-elle ?'],
        ['fr', 'Combien de symphonies Beethoven a-t-il écrites ?'],
      ],
    },
    {
      schema: 'who-painted',
      match: {
        en: ['Who painted the Mona Lisa?', 'Which Spanish Surrealist painted The Persistence of Memory?'],
        fr: ['Qui a peint La Joconde ?', 'Quel peintre espagnol a peint Les Ménines en 1656 ?'],
      },
      nonMatch: [
        [
          'en',
          'Which 1920 silent horror film, famous for its distorted painted sets, is a landmark of German Expressionism?',
        ],
        ['en', 'Pablo Picasso painted Guernica in 1937 as a response to the bombing of which town?'],
        ['fr', 'Quel tableau de Pablo Picasso, peint en 1937, dénonce le bombardement d’une ville basque ?'],
        ['fr', 'Les peintures rupestres de la grotte de Lascaux se trouvent dans quel pays ?'],
      ],
    },
    {
      schema: 'who-wrote',
      match: {
        en: [
          'Who wrote the novel Moby-Dick?',
          'Which Irish playwright wrote Waiting for Godot?',
          'Which medieval Italian poet wrote The Divine Comedy?',
        ],
        fr: ['Qui a écrit le roman Madame Bovary ?', 'Quel dramaturge irlandais a écrit En attendant Godot ?'],
      },
      nonMatch: [
        ['en', 'How old was Mozart when he wrote his first symphony?'],
        // Composer-of-work is a different family, deliberately not this schema.
        ['en', 'Which composer wrote the ballet Swan Lake?'],
        ['fr', 'Quel compositeur a écrit le ballet Le Lac des cygnes ?'],
        ['fr', 'Quelle comédie-ballet créée en 1673 est la dernière œuvre écrite par Molière ?'],
      ],
    },
  ]
  for (const { schema, match, nonMatch } of cases) {
    for (const [lang, texts] of Object.entries(match)) {
      for (const text of texts) {
        assert.equal(matchTemplateSchema(text, lang), schema, `expected ${schema} (${lang}): ${text}`)
      }
    }
    for (const [lang, text] of nonMatch) {
      assert.notEqual(matchTemplateSchema(text, lang), schema, `expected NOT ${schema} (${lang}): ${text}`)
    }
  }
})

test('template budget: a cell at its budget passes, one over it fails with the contract message', () => {
  const budgets = { _default: 3, 'capital-of|geography|en': 2 }
  const capital = (id, country) => question(id, `What is the capital of ${country}?`, { category: 'geography' })

  const atBudget = validateQuestionFiles(
    [entry('questions/x.json', [capital('geo-0001', 'Peru'), capital('geo-0002', 'Mongolia')])],
    { templateBudgets: budgets },
  )
  assert.equal(atBudget.errors.length, 0, atBudget.errors.join('; '))
  assert.equal(atBudget.warnings.length, 0)
  assert.equal(atBudget.templateQuestions, 2)

  const oneOver = validateQuestionFiles(
    [
      entry('questions/x.json', [
        capital('geo-0001', 'Peru'),
        capital('geo-0002', 'Mongolia'),
        capital('geo-0003', 'Zambia'),
      ]),
    ],
    { templateBudgets: budgets },
  )
  // A violation is an ERROR, never a warning.
  assert.equal(oneOver.errors.length, 1, oneOver.errors.join('; '))
  assert.equal(oneOver.warnings.length, 0)
  assert.equal(
    oneOver.errors[0],
    "questions/x.json [geo-0003]: template budget exceeded for 'capital-of' in geography/en (3/2 used): rephrase with a different fact schema, or raise the budget in scripts/template-budgets.json and justify it in the PR body.",
  )
})

test('template budget: a new cell defaults to 3', () => {
  const budgets = { _default: 3 }
  const instrument = (id, text) => question(id, text)

  const atDefault = validateQuestionFiles(
    [
      entry('questions/x.json', [
        instrument('musi-0001', 'How many strings does a classical guitar have?'),
        instrument('musi-0002', 'How many keys does a grand piano have?'),
        instrument('musi-0003', 'How many strings does a standard violin have?'),
      ]),
    ],
    { templateBudgets: budgets },
  )
  assert.equal(atDefault.errors.length, 0, atDefault.errors.join('; '))
  assert.equal(atDefault.templateQuestions, 3)

  const oneOver = validateQuestionFiles(
    [
      entry('questions/x.json', [
        instrument('musi-0001', 'How many strings does a classical guitar have?'),
        instrument('musi-0002', 'How many keys does a grand piano have?'),
        instrument('musi-0003', 'How many strings does a standard violin have?'),
        instrument('musi-0004', 'How many keys does a church organ have?'),
      ]),
    ],
    { templateBudgets: budgets },
  )
  assert.equal(oneOver.errors.length, 1, oneOver.errors.join('; '))
  assert.match(oneOver.errors[0], /template budget exceeded for 'keys-of-instrument' in music\/en \(4\/3 used\)/)
})

test('template budgets: the budgets object contract is enforced before any counting', () => {
  const geo = [question('geo-0001', 'What is the capital of Peru?', { category: 'geography' })]
  const run = (budgets) => validateQuestionFiles([entry('questions/x.json', geo)], { templateBudgets: budgets })

  assert.match(run({ _default: 0 }).errors[0], /"_default" must be a positive integer, got 0/)
  assert.match(run({ 'capital-of|geography|en': 2 }).errors[0], /missing "_default"/)
  assert.match(run({ _default: 3, 'bogus|geography|en': 2 }).errors[0], /is not a schema\|category\|lang cell/)
  assert.match(run({ _default: 3, 'capital-of|geography|de': 2 }).errors[0], /is not a schema\|category\|lang cell/)
  assert.match(run({ _default: 3, 'capital-of|geography|en': 1.5 }).errors[0], /must be a positive integer, got 1\.5/)
})

test('golden: the current bank passes the template gate at adoption budgets', () => {
  // Loads the real questions tree relative to this file (cwd-independent) and
  // runs the module exactly as the CLI does, with the committed budgets file.
  const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..')
  const pendingRoot = join('questions', 'pending') + '/'
  const files = readdirSync(join(repoRoot, 'questions'))
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => join('questions', f))
  if (existsSync(join(repoRoot, 'questions', 'pending'))) {
    files.push(
      ...readdirSync(join(repoRoot, 'questions', 'pending'))
        .filter((f) => f.endsWith('.json'))
        .sort()
        .map((f) => join('questions', 'pending', f)),
    )
  }
  const entries = files.map((path) => ({
    path,
    questions: JSON.parse(readFileSync(join(repoRoot, path), 'utf8')),
    pending: path.startsWith(pendingRoot),
  }))
  const r = validateQuestionFiles(entries)
  assert.deepEqual(
    r.errors.filter((e) => e.includes('template')),
    [],
    r.errors.filter((e) => e.includes('template')).join('; '),
  )
  assert.ok(r.templateQuestions > 0, 'the template gate must have counted the real bank')
})
