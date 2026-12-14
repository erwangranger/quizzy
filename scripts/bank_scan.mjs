// Scans the shipped question banks and the custom-bank sample decks for
// markup, non-https source URLs, and suspicious schemes. Reads repo path argv[2].
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

// Advisory only: hosts not on the allowlist get a HOST-NOT-ALLOWLISTED flag for
// reviewer confirmation. The scan never fails on this flag (exit code stays 0).
const allowedHosts = new Set(
  JSON.parse(readFileSync(fileURLToPath(new URL('./source-host-allowlist.json', import.meta.url)), 'utf8')).hosts,
)

const root = process.argv[2]
const dirs = [join(root, 'questions'), join(root, 'public')]
const files = []
for (const d of dirs) {
  for (const f of readdirSync(d)) if (f.endsWith('.json')) files.push(join(d, f))
}
const markup = /<\s*\/?\s*[a-zA-Z][^>]*>/
const schemeRx = /(javascript:|data:|vbscript:)/i
const report = []
let total = 0
const sourceHosts = new Map()
for (const file of files) {
  let data
  try {
    data = JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    report.push(`PARSE-ERROR ${file}`)
    continue
  }
  if (!Array.isArray(data)) {
    report.push(`NOT-ARRAY ${file}`)
    continue
  }
  data.forEach((q, i) => {
    total++
    const texts = [q.question, q.correct_answer, ...(q.incorrect_answers ?? []), q.explanation].filter(
      (x) => typeof x === 'string',
    )
    for (const t of texts) {
      if (markup.test(t)) report.push(`MARKUP ${file} idx=${i} id=${q.id}`)
      if (schemeRx.test(t)) report.push(`SCHEME-IN-TEXT ${file} idx=${i} id=${q.id}`)
    }
    if (q.source_url != null) {
      if (typeof q.source_url !== 'string' || !/^https:\/\//.test(q.source_url))
        report.push(`NON-HTTPS-SOURCE ${file} idx=${i} id=${q.id}`)
      else {
        let url = null
        try {
          url = new URL(q.source_url)
        } catch {
          report.push(`BAD-URL ${file} idx=${i}`)
        }
        if (url) sourceHosts.set(url.host, (sourceHosts.get(url.host) ?? 0) + 1)
        // Exact hostname match only; no substring or suffix matching.
        if (!url || !allowedHosts.has(url.hostname)) {
          report.push(`HOST-NOT-ALLOWLISTED ${file} idx=${i} id=${q.id} host=${url ? url.hostname : '(unparseable)'}`)
        }
      }
    }
  })
}
console.log('files:', files.length, 'questions:', total)
console.log('findings:', report.length ? report.join('\n') : 'none')
console.log(
  'source_url hosts (count):',
  JSON.stringify([...sourceHosts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 40)),
)
