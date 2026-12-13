# Template census

Post-campaign snapshot of the question pool's template (fact-schema) composition, with the draw-constraint trip-wire verdict. Authoring-facing: these numbers are for people writing and reviewing questions, not for players.

- Snapshot: main `ecc240f` (wave-7 merge of the GK growth campaign, PR #207), 2026-12-13
- Scope: `questions/*.json` + `questions/pending/*.json` (launcher banks under `public/` are out of scope, same as the near-duplicate scan)
- Pool: 2215 questions (general knowledge 1030 en + 1030 fr, recent-news 75 en + 74 fr, course-materials 6 fr)
- Regenerate with `node scripts/template-census.mjs` (also regenerates `scripts/template-budgets.json`)

## Why this exists

The shipped-bank near-duplicate gate (token Jaccard >= 0.8) is blind to template clones. At main `a98b57a` a SequenceMatcher pass at 0.8 found 50 clone pairs across the shipped pools, and every one sat at token Jaccard 0.40-0.78, below the gate (worst pair 0.78). Template clones share the interrogative form and differ only in the entity ("What is the capital of X?"), which token overlap undersells. That blind spot is why the schema gate (`TEMPLATE_SCHEMAS` in `scripts/question-validation.mjs`) and this census exist.

## Registered schemas

Seven fact schemas, matched against `normalizeForTemplate` output (lowercase, NFD accent-stripped, punctuation as spaces), en+fr where applicable:

| schema | shape |
| --- | --- |
| capital-of | both directions ("What is the capital of X" / "X is the capital of which country") |
| river-through-place | "Which river flows through X" |
| longest-river | "What is the longest river ..." |
| element-symbol | "Which element has the symbol N" |
| keys-of-instrument | "How many keys does a piano have" |
| who-painted | "Who painted X" |
| who-wrote | "Who wrote X" |

Question forms (how-many, in-what-year, who-was-first, generic which-river) are deliberately not registered: capping them would cap the canonical interrogative form of whole categories.

Zero-growth budgets per (schema, category, lang) cell live in `scripts/template-budgets.json`, generated at adoption stock and enforced as errors by the validator. New cells default to 3. Raising a budget is a hand edit plus a one-line justification in the PR body; a census rerun that would raise a cell prints a loud BUDGET RAISED block instead of doing it silently.

## Census table

raw = questions in the cell; templated = questions matching a registered schema; the trip-wire reads the largest single-schema share, not the cell's total templated share.

| category | lang | raw | templated | share | per-schema counts | largest single schema |
| --- | --- | ---: | ---: | ---: | --- | --- |
| arts-literature | en | 134 | 20 | 14.9% | who-wrote=13, who-painted=7 | who-wrote 9.7% |
| arts-literature | fr | 136 | 17 | 12.5% | who-wrote=11, who-painted=6 | who-wrote 8.1% |
| course-materials | fr | 6 | 0 | 0.0% | - | - |
| entertainment | en | 122 | 0 | 0.0% | - | - |
| entertainment | fr | 124 | 0 | 0.0% | - | - |
| food-drink | en | 88 | 0 | 0.0% | - | - |
| food-drink | fr | 86 | 0 | 0.0% | - | - |
| geography | en | 126 | 18 | 14.3% | capital-of=7, river-through-place=6, longest-river=5 | capital-of 5.6% |
| geography | fr | 127 | 18 | 14.2% | capital-of=7, river-through-place=6, longest-river=5 | capital-of 5.5% |
| history | en | 127 | 3 | 2.4% | capital-of=1, who-painted=1, who-wrote=1 | capital-of 0.8% |
| history | fr | 129 | 3 | 2.3% | capital-of=1, who-painted=1, who-wrote=1 | capital-of 0.8% |
| music | en | 88 | 4 | 4.5% | keys-of-instrument=3, who-wrote=1 | keys-of-instrument 3.4% |
| music | fr | 85 | 3 | 3.5% | keys-of-instrument=3 | keys-of-instrument 3.5% |
| recent-news | en | 75 | 0 | 0.0% | - | - |
| recent-news | fr | 74 | 0 | 0.0% | - | - |
| science | en | 136 | 4 | 2.9% | element-symbol=4 | element-symbol 2.9% |
| science | fr | 136 | 4 | 2.9% | element-symbol=4 | element-symbol 2.9% |
| sports-leisure | en | 121 | 0 | 0.0% | - | - |
| sports-leisure | fr | 121 | 0 | 0.0% | - | - |
| technology | en | 88 | 0 | 0.0% | - | - |
| technology | fr | 86 | 0 | 0.0% | - | - |
| total | | 2215 | 94 | 4.2% | | |

## Budget reconciliation

The census rerun at this snapshot regenerated the budget file byte-identical to the committed one ("raised vs previous file: none"). All 21 cells equal their budgets: zero stock movement across the 28-batch GK campaign (+500 questions per language). The campaign added zero registered-schema questions; the entire 94-question templated stock is the pre-gate adoption stock. Enforcement check at this snapshot: `npm run validate:questions` green over all 2215 questions, exit 0.

## Draw-constraint trip-wire: the deferral stands

The pinned trigger: if any registered schema reaches 15% of its (category, lang) cell at the post-campaign census, a spec card proposes a per-game same-schema cap of 1 question per 10-question single-category game. Result: no cell is close. The largest single-schema shares:

- who-wrote, arts-literature en: 13/134 = 9.7%
- who-wrote, arts-literature fr: 11/136 = 8.1%
- capital-of, geography en: 7/126 = 5.6%
- capital-of, geography fr: 7/127 = 5.5%
- keys-of-instrument, music fr: 3/85 = 3.5%

Everything else is at or below 3.4%. The deferral of the per-game draw constraint stands; no draw constraint was implemented. If a future pool change pushes a cell over 15%, the census run flags it and the same decision path applies.

## Player-facing surfaces

Starter category chips keep showing raw counts. An in-app effective-variety display is out of scope (this is an authoring metric, and a second number on the chip is player noise). Revisit only on explicit ask.
