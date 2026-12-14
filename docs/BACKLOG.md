# Backlog

Open work only. Finished work lives in `CHANGELOG.md` and git history; the roadmap is SPEC §6.

## Roadmap status (2026-11-06)
- Phases 0–3: done.
- Phase 4: done except a real-device check of 4.4 — after "Add to Home Screen" on iOS Safari, the installed app starts and plays a full game in airplane mode. Not yet recorded as done.
- Phase 5: built (laptop scheduled task, see README "Weekly news questions"). Acceptance is pending: the first "Run now" producing a valid PR (below).

## Phase 5 follow-ups
- One-time setup on the laptop: authenticate `gh` for github.com with push and PR rights on `erwangranger/quizzy` (`gh auth status` and `git ls-remote --heads origin` must succeed under the scheduled task's environment), create the `quizzy-news` scheduled task, then "Run now". Not yet done. That first run is the acceptance check. Web search inside a scheduled run is not documented, so confirm it works there.
- GA `question_shown` by category can show whether Recent News earns a weekly batch, or whether a fortnightly cadence is enough. Closing condition: decide weekly vs fortnightly when >= 8 full weeks of post-GA `question_shown` data exist AND >= 200 recent-news `question_shown` events.

## Resume follow-ups
- Not yet verified on a device: resume after a real phone call / iOS tab kill, French resume UI.

## Mobile UI review and fresh README screenshots (owner request, 2026-12-12)
Two linked items, sequenced after the custom-deck fold below merges: the fold changes the Starter, which is exactly what both need to capture, so review and screenshot the folded UI once, not twice.

- Mobile UI review: a complete pass of every screen as it renders on a phone (Starter with the folded Custom section, question, reveal, pass-and-play interstitial, game-over, About, installed-PWA mode) against SPEC §4 (portrait mandated). Audit touch-target sizes, viewport and scroll behavior, and fr-locale rendering. Emulation-based in this environment; real-device confirmation stays with the owner, same as the Phase 4.4 check and the resume device items above. Findings become one issue per defect, fixed through the normal PR flow.
- Fresh README screenshots: the README embeds four (start, question, answer, game-over) and they predate the custom-deck loader, the new themes, flag-this-question, A-E choice labels, and the player name on game-over. Regenerate them from the post-fold, post-review UI, same filenames so the README needs no edits; while in there, consider adding an About shot since the launcher is now the custom banks' front door.

## Special categories from course materials (shipped 2026-12-11)
- Shipped: the offline generation pipeline, no AI calls from the client (SPEC non-goal unchanged). The [`.claude/commands/course-questions.md`](../.claude/commands/course-questions.md) recipe turns a course PDF/text into a pending batch (`category: "course-materials"`), `promote:pending` routes reviewed questions into `questions/course-materials_<lang>.json`, and the Starter's **Course materials** chip drills them. Worked example: 6 fr questions from the IAE Bordeaux "capital humain" deck (Arezki, Keramidas & Soldo, 2016).
- Chip gate (2026-12-13, issue #147): a Starter category chip renders only when the category's full unfiltered per-language pool can fill the largest offered game length (20). The 6-question fr worked example stays below the bar, so its chip is hidden at every difficulty setting while its questions keep serving "all categories" mixed play. Re-entry condition: when any language's course-materials pool reaches 20 questions, the chip reappears automatically, no further work and no doc-driven re-enable step.

## Custom deck paste/upload (shipped 2026-12-11)
- Both halves shipped: `?bank=` URLs (remote, relative, inline base64) + the About quick-launch list, and the Starter paste/upload loader (file picker + paste box, readable error lines, category chips refresh). See CHANGELOG "Custom question banks" and issue #11.

## Custom deck fold into a collapsed Starter section (shipped 2026-12-12)
- Shipped in PR #33: the loader now lives in a collapsed "Custom" section below the Start button, folded by default, toggle is the section heading with `aria-expanded`/`aria-controls`, paste-in-progress text survives fold/unfold. Owner request 2026-12-12, mockup in `docs/design/custom-deck-section-mockup.png`. Runtime parity (loaded deck behaves identically to the same deck via `?bank=`) verified under receipt 581; static gate under 507.
- The parity rule stands for any future loader change: a URL-loaded deck and a loaded one must behave identically.

## Test coverage gaps (2026-11-07, from the game-over modal regression)
The modal bug (render line dropped from `App.vue` in 0762018, no test caught it) exposed a structural gap: the suite has exactly one component-mount test (`app-game-over.test.ts`, solo happy path). Nothing mounts App at intro, in multiplayer, or mid-reveal, so every conditional render branch is dark. Audit from 2026-11-07 (three read-only passes: render wiring, store actions/getters, persistence/locales/analytics flows):

### P1 — same failure class as the modal bug (render/store-to-DOM wiring, silent breakage)
- `<Intro>` render (`App.vue:22`) — dropped line = blank main at boot; store tests only assert the `currentView` string.
- `<StarPower />` + the `starPower` flag (`GameBoard.vue:8`, `store.starPowerOn` 1.6s timer) — no test touches `starPower` at any level.
- Pass-and-play interstitial (`GameBoard.vue:13-17,36-44`) — the `showInterstitial` computed and Ready→`readyNext()` un-pause are never asserted; a stuck-forever interstitial passes the suite.
- Next button `v-if="showNext"` (`Questions.vue:73`) — dropped = every game dead-ends at question 1 with green tests.
- About panel + menu toggle (`App.vue:5-8,17`, `aboutToggle`) — zero tests at any level.
- GameOverModal multiplayer branch (`GameOverModal.vue:16-34`) — ranking `<ol>`, rank labels, rematch/new-game buttons; the new regression test mounts solo only.
- `<UpdatePrompt>` render (`App.vue:29`) — `promptShow` never true in tests; needs a mocked `onNeedRefresh`.
- Reveal choice classes (`store.styleButtons` → `Questions.vue:14` `:class="choice.classes"`) — zero `.classes` assertions; reveal coloring could silently revert.

### P2 — user-visible, zero coverage
- Saved-game restore completeness: `hiddenChoices`, `poolReset`, and `setup.{lang, categories, difficulty, hideChoices, weightByDifficulty, players}` can be dropped from `writeSavedGame`/`resumeGame` with zero failures — resumed quizmaster games would leak answers on screen; resumed fr games render English. Pin each field in the saved-game describe of `store.test.ts`.
- `src/locales/` has no test file: `t()` param substitution, `categoryLabel` custom-bank branch ("Custom: {bank}"), fr dictionary values. Only compile-time key parity exists.
- Analytics event names + param keys (`game_start`, `game_resume`, `page_view`, `question_shown`, `question_answered`, `share_tapped`): bare string literals, `event()` swallows all errors — a typo = silent GA4 data loss.
- Resume button (`Starter.vue:4-7`, `v-if="saved"`), pool-reset banner (`Questions.vue:3`), quizmaster hide-choices DOM hinge (`Questions.vue:27-31`), ScoreDots `.correct/.incorrect` classes, wake-lock lifecycle (`requestWakeLock`/`releaseWakeLock`), `categories` getter, reset-seen button → `clearSeenQuestions`, `chooseLang` wiping category selection (`Starter.vue:156-158`), main.ts `?bank=` bootstrap order (second `createPinia()` drops the custom preselect — documented trap).

### P3 — nice-to-have
- Static PWA shell invariants: icon paths in `index.html`/manifest, workbox `globPatterns` must keep `json` (banks are precached offline).
- `index.html:2` hardcodes `lang="en"`; never updates on `setLocale` (accessibility nit).
- `scoreMessage` ratio thresholds; `peekSavedGame` shape hardening. (The customQuizzes-vs-`public/` check shipped as the launcher gate in `validate:questions`.)

**Highest-leverage fix**: one parametrized App-level test — fresh pinia → Intro renders; `startGame` → GameBoard/Questions; 2 players pass-and-play → interstitial; `revealAnswer` → Next; last round → modal (both solo and multiplayer branches); mocked `onNeedRefresh` → UpdatePrompt. Catches most P1s in one file.

## Logic-bank polish (low priority, from the 2026-11-06 50-agent review)
- The review fixed all 27 defects (CHANGELOG, "Logic and reasoning banks"). Left unfixed, in priority order:
- 8 jokes run 9–11 words (guide is ≤8): logic-0011, 0041, 0044 en; logic-fr-0025, 0034, 0035, 0041, 0043.
- Option-prefix inconsistency in ~6 pairs (mixed "The "/bare/"Both"/"His" starts within one choice set): logic-0016, 0027, 0029, 0031, 0035, 0039, 0040.
- Spelled-out numbers vs the digit style in 5 questions (logic-0004, 0020, 0026, 0030, 0045); also "ten to one" spelled out in logic-0016's explanation.
- logic-0003 wastes a distractor slot: first two wrong answers are the same logical claim (the converse), so both fall to one elimination — replace one with a distinct false claim.
- Difficulty calibration: logic-0028 and logic-0045 are labeled 3 but the question text hands over the decisive premise, so 2 fits; logic-0002 opens on a dangling "In her village" with no named character.
- fr phrasing nits across ~15 questions (stiff calques that are still grammatical): "Que suit-il à coup sûr ?" (fr-0006), "dix pour un" for dix contre un (fr-0016), "Une moitié" for Un demi (fr-0019/0026), "Que révèle ce motif ?" (fr-0035), passé simple "furent" (fr-0048), and more in the review transcript.

## Decisions to keep (so they aren't re-proposed)
- No router / URL-per-screen: game state is not URL-addressable (only one saved game, in localStorage) so deep links would dead-end, and a router is a new runtime dependency. Screen analytics use virtual `page_view` events instead (see CHANGELOG "Google Analytics").
- The GA Measurement ID is public and committed in `.env.production`; a Measurement Protocol API secret, if ever needed, must never be committed.
- `Questions.vue` has a scoped bare-`div` card rule that leaks onto any new block `div` inside the card. Reset margin/padding/min-width/border-radius/background explicitly, as `.foot`, `.foot-actions` and `.tally` do.
- Out of scope unless the owner asks: accounts, sound, timers, haptics, landscape (SPEC §4 mandates portrait). Theming left this list by owner request: the color-scheme picker shipped in #23 (see SPEC §4).
- The About launcher (`src/components/About.vue`, `customQuizzes`) is the content promise: every bank it lists is content and must pass the shipped-bank gate in `validate:questions` (exactly 4 incorrect answers, no newlines in options, difficulty 1-3, absolute `source_url`). Exemptions are named per file with a one-line reason, never a glob: `demo-bank.json` and `sample-bank.json` (they demo the `?bank=` mechanics, not content), and the logic banks on `source_url` only (self-contained reasoning puzzles, nothing to cite; shape and difficulty gates still apply). A bank dropped into `public/` without a launcher entry fails validation until it declares itself. At runtime, launcher banks still follow the lenient custom-bank rules (normalization on load), not the full `questions/` schema. Don't move them under the `questions/` validator without a reason.
- `public/demo-bank.json` content is deliberately trivial (capital of France, 2+2) — it demos the `?bank=` mechanics, not question quality.
