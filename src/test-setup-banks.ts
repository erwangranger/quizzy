// Vitest setup: preloads every shipped question bank before each test file.
// The banks ship as fetched JSON assets rather than imports, and jsdom has no
// server to fetch them from. This serves the bank URLs straight from
// questions/ and passes every other request through to the real fetch. The
// preload keeps the synchronous pool-reading tests working as they did when
// the banks were eager imports.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { loadAllBundledBanks } from './questions/bundled'

// Vitest runs from the project root (npm test), so questions/ sits at cwd.
// import.meta.url is not a file: URL under jsdom, so it cannot anchor the path.
const questionsDir = join(process.cwd(), 'questions')
const bankFiles = new Set(readdirSync(questionsDir).filter((f) => f.endsWith('.json')))
const realFetch = globalThis.fetch

globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const href = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  const { pathname } = new URL(href, 'http://localhost/')
  const name = pathname.split('/').pop() ?? ''
  if (pathname.includes('/questions/') && bankFiles.has(name)) {
    return new Response(readFileSync(join(questionsDir, name), 'utf8'), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
  }
  return realFetch(input, init)
}) as typeof fetch

await loadAllBundledBanks()
