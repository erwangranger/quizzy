// Pre-loaded custom quizzes shared by the About panel and the Starter's
// Custom banks section: bank files under public/, served at the app root.
// A quiz is one entry here + the .json file; About links to it with a
// relative ?bank= parameter, the Starter loads it in place through the same
// parameter. The launcher gate in scripts/validate-questions.mjs regex-parses
// this exact literal ({ name, file } entries with single-quoted strings,
// closing ] on its own line), so keep the shape and never add fields.
export const customQuizzes = [
  { name: 'Canada sample', file: 'sample-bank.json' },
  { name: 'Quick demo', file: 'demo-bank.json' },
  { name: 'Logic and reasoning (en)', file: 'logic-bank_en.json' },
  { name: 'MCP Gateway', file: 'mcp-gateway-bank.json' },
  { name: 'Models as a Service (MaaS)', file: 'maas-bank.json' },
  { name: 'Pluralisme dans les organisations (fr)', file: 'pluralisme.json' },
  { name: 'Logique et raisonnement (fr)', file: 'logic-bank_fr.json' },
  { name: 'Red Hat AI 3.6', file: 'redhat-ai-36-bank_en.json' },
  { name: 'Costa Rica', file: 'costa-rica-bank_en.json' },
  { name: 'Pour les neveux', file: 'pour-les-neveux.json' },
]
