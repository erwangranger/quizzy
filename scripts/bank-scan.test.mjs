// Tests for the source_url host flag in scripts/bank_scan.mjs. Runs the real CLI
// against fixture banks and checks stdout, stderr and exit code.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const scanner = join(dirname(fileURLToPath(import.meta.url)), 'bank_scan.mjs')

const question = (id, source_url) => ({
  id,
  question: 'Which river flows through Vienna?',
  correct_answer: 'Danube',
  incorrect_answers: ['Rhine', 'Elbe', 'Po'],
  explanation: 'The Danube is the second-longest river in Europe.',
  source_url,
  as_of: null,
  category: 'geography',
})

// Writes one bank under <root>/questions and an empty <root>/public, then scans it.
function scanBank(questions) {
  const root = mkdtempSync(join(tmpdir(), 'bank-scan-test-'))
  mkdirSync(join(root, 'questions'))
  mkdirSync(join(root, 'public'))
  writeFileSync(join(root, 'questions', 'geo_en.json'), JSON.stringify(questions, null, 2))
  return spawnSync(process.execPath, [scanner, root], { encoding: 'utf8' })
}

test('allowlisted host produces no host flag and exit code 0', () => {
  const r = scanBank([question('geo-0001', 'https://en.wikipedia.org/wiki/Danube')])
  assert.equal(r.status, 0, r.stderr)
  assert.equal(r.stderr, '')
  assert.doesNotMatch(r.stdout, /HOST-NOT-ALLOWLISTED/)
  assert.match(r.stdout, /findings: none/)
})

test('non-allowlisted host is flagged with the host, scan still exits 0', () => {
  const r = scanBank([
    question('geo-0001', 'https://evil.example.com/danube'),
    // Lookalike: contains an allowlisted name as a substring; must not match.
    question('geo-0002', 'https://en.wikipedia.org.evil.example/wiki/Danube'),
  ])
  assert.equal(r.status, 0, r.stderr)
  assert.equal(r.stderr, '')
  assert.match(r.stdout, /HOST-NOT-ALLOWLISTED .* id=geo-0001 host=evil\.example\.com/)
  assert.match(r.stdout, /HOST-NOT-ALLOWLISTED .* id=geo-0002 host=en\.wikipedia\.org\.evil\.example/)
})

test('malformed URL produces a flag instead of a crash, exit code 0', () => {
  const r = scanBank([question('geo-0001', 'https://exa mple.com/broken')])
  assert.equal(r.status, 0, r.stderr)
  assert.equal(r.stderr, '')
  assert.match(r.stdout, /BAD-URL .* idx=0/)
  assert.match(r.stdout, /HOST-NOT-ALLOWLISTED .* id=geo-0001 host=\(unparseable\)/)
})
