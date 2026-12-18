# Quizzy 🥴

A free quiz you can play in your browser — alone, or with a group of friends sharing one device.

**👉 Play it here: [https://erwangranger.github.io/quizzy/](https://erwangranger.github.io/quizzy/)**

No account, nothing to install — open the link and play. It works on phones, tablets, and computers, and it's available in English and French.

---

## What it looks like

The whole flow, from setup to game over, as it looks on a phone:

<p align="center">
  <img src="docs/screenshots/ios/start.png" alt="The Quizzy start screen: choose the number of players, a language, a category, and the number of questions" width="280">
  <img src="docs/screenshots/ios/question.png" alt="A question with five answer choices" width="280">
  <img src="docs/screenshots/ios/answer.png" alt="A revealed question showing the correct answer in green, wrong ones in red, and an explanation" width="280">
  <img src="docs/screenshots/ios/game-over.png" alt="Game over screen showing the final score and a category breakdown" width="280">
</p>

- **Start:** pick how many players, then choose a language, a category, and how many questions.
- **Question:** answer multiple-choice questions at your own pace.
- **Answer:** after each answer you instantly see whether you were right, along with a short explanation.
- **Game over:** you get your score and a breakdown by category.

## How to play

1. **Choose how many players** — 1 to 4. One player is a solo game; two or more play together (see below).
2. **Weight by Difficulty** *(optional)* — tick this to make harder questions worth more points. Left off, every question scores the same.
3. **Pick a language** — English (`en`) or French (`fr`).
4. **Pick a difficulty** *(optional)* — Easy, Medium, or Hard draws only that difficulty; leave it on **Any** for a mix.
5. **Pick a category**: Geography, History, Science, Arts & Literature, Entertainment, Sports & Leisure, Music, Food & Drink, Technology, or Recent News. A chip appears only when the category can fill the largest offered game length (20 questions) in the chosen language, so the chip list is derived from the shipped banks and differs a little by language: English shows 10 chips, and French shows the same 10 (its Course materials worked example holds 6 questions, under the bar).
6. **Pick how many questions** — 5, 10, 15, or 20.
7. Hit **Start** and answer the questions. Not sure about one? **Skip** it — no penalty, it just moves on.
8. At the end, check your score and start another round, or head back to the menu.
9. Played a lot and want the full deck fresh again? **About → "Reset question history"** clears the seen-question memory.

### Playing with friends

Two ways to play together on one device:

- **Pass-and-play** — pass the device around; each player answers on their turn. The strip at the bottom keeps everyone's score.
- **Quizmaster** — one person reads the questions aloud while everyone else writes their answers down. The quizmaster reveals each answer and marks who got it right.
  - Quizmaster-only option: **Hide Choices** — keep answer choices on screen for the quizmaster only, so players answer without seeing the options.

To set up either one, pick 2 or more players on the start screen, enter each player's name, and choose **Pass and Play** or **Quizmaster**.

## Install it as an app

Quizzy is a progressive web app (PWA): you can add it to your home screen or desktop and it behaves like a regular app — full screen, no browser bars, and it keeps working offline.

- **Chrome/Edge (Android/Desktop):** a banner appears when you visit the site; tap "Add to Quizzy".
- **Safari (iOS):** tap the Share button → "Add to Home Screen".
- **Firefox (Android):** tap the menu (⋮) → "Add to Home Screen" or "Install".

Once installed, Quizzy launches full screen like any other app, with no browser bars. It works offline (the app shell and questions are cached).

## Tips

- The **menu button** in the top-right corner opens an About panel with the app version, install instructions, a link to the source code, and a way to report a problem.
- Interrupted by a phone call or a closed tab? Your game is saved on the device. Reopen Quizzy and tap **Resume game** on the start screen to pick up where you left off.
- Quizzy avoids repeating recent questions, and a message tells you when it starts over.

Quizzy is built with Vue 3, Pinia, TypeScript, Vite and SCSS. Questions live as JSON files in `questions/` — no external API (see the data model in [`docs/SPEC.md`](docs/SPEC.md)). Only questions with `reviewed: true` are bundled into the build; new banks land in `questions/pending/` until reviewed.

**Prerequisites** (for the development setup below):

- **Node.js 22.22.2 or newer** — the version CI runs (`.nvmrc` pins `22.22.2`). `package.json` sets `engines.node` to `^22.22.2`, matching CI.
- **python3** — required by `npm run validate:questions`, which runs `scripts/length_tell_audit.py`. No minimum Python version is pinned in the repo; the script uses only the standard library. No other npm script calls python3.

```bash
npm install
npm run dev                       # dev server
npm test                          # unit tests
npm run validate:questions        # validate question files (incl. questions/pending/)
npm run promote:pending           # move reviewed pending questions into their shipped banks (news, course materials, general knowledge)
npm run build && npm run preview  # production build + local preview
```
The site deploys to GitHub Pages automatically on every push to `main`.

## Remotes

GitHub (`origin`, `erwangranger/quizzy`) is the only remote. It holds `main`, tags, release-please, the GitHub Pages deploy, and every PR (news and course-material batches included).

Work goes through branches and pull requests. Nothing is merged by automation: PRs are never auto-merged, and auto-merge is never enabled. A human merges after review.

```bash
git fetch origin
```

## Custom question banks

Play Quizzy with your own questions by sharing a `?bank=` URL. Three forms of the bank value work:

- **Remote file**: `https://…/?bank=https://host.com/my-bank.json` — the bank is fetched from any CORS-enabled host (GitHub raw, Pages, gists).
- **Relative path**: `https://…/?bank=my-bank.json` — a file next to the app (the sample: [`public/sample-bank.json`](public/sample-bank.json), demoable at `/?bank=sample-bank.json`).
- **Inline**: `https://…/?bank=<base64url JSON>` — the bank travels inside the URL; works from any host. Keep it under ~2000 characters.
- **Inline, compressed** (share links for decks you paste or upload): `https://…/?bank=z.<base64url deflate>` — same idea, deflate-compressed so real decks fit.

Open the Starter's **Custom banks** section: every pre-made quiz shows a short link like `https://erwangranger.github.io/quizzy/?bank=costa-rica-bank_en.json` (the file name, no compression), and any deck you paste or upload shows its own inline link, each with a **Copy link** button. A relative `?bank=` value must be a `.json` path inside the app's public folder: absolute paths, `//host/…` and `..` are refused. Links over ~2000 characters get a warning (some chat apps cut long URLs). A damaged link shows an error screen instead of opening a normal game.
A worked example ships with the app: the 50-question bilingual [logic and reasoning bank](public/logic-bank_en.json) ([French](public/logic-bank_fr.json)), demoable at `/?bank=logic-bank_en.json` and `/?bank=logic-bank_fr.json`.
A second worked example ships with the app: the 40-question [MCP Gateway bank](public/mcp-gateway-bank.json) — what the Model Context Protocol is, what the MCP Gateway does and does not do, and the patterns and anti-patterns of governing agent traffic. Every question links back to its source (the [MCP Gateway on OpenShift guide](https://rh-aiservices-bu.github.io/mcp-gateway-guide/modules/main/index.html) or the [MCP specification](https://modelcontextprotocol.io/specification/2025-06-18)) via the Source link on the reveal screen. Demoable at `/?bank=mcp-gateway-bank.json`.
A third worked example ships with the app: the 20-question French [organizational pluralism bank](public/pluralisme.json) — pluralisme institutionnel, contextes pluralistes, organisations hybrides et fluidité, built from university course readings. Demoable at `/?bank=pluralisme.json`.
A fourth worked example ships with the app: the 25-question French bank [Pour les neveux](public/pour-les-neveux.json) — Pokémon, fancy cars and general knowledge for kids aged 9 and 12, with a source link per question. Demoable at `/?bank=pour-les-neveux.json` (the Starter's Custom section lists it as "Pour les neveux").

**Pre-filled link**: the setup can also be set in the URL, so one link opens the Starter ready to play:

- `?lang=fr` (or `en`) sets the interface and question language. An unknown value is ignored.
- `?players=N` (1 to 8) sets the number of players; two or more default to pass-and-play. An invalid value is ignored.
- Both combine with `?bank=`. When a bank is loaded, its own language wins over `?lang=`, because its questions must match the language. The bank preset also sets the Custom category and a default of 10 questions. In French the chip reads `Personnalisé: {bank}` instead of `Custom: {bank}`.

Example, the Pour les neveux bank in French for two players: `https://erwangranger.github.io/quizzy/?bank=pour-les-neveux.json&lang=fr&players=2`

**Authoring a bank**: an array of question objects. Required: `question`, `correct_answer`, `incorrect_answers` (exactly 4 — 3 plausible + 1 joke answer). Optional and defaulted when missing: `id` (`bank-NNNN`), `lang` (`en`), `difficulty` (2), `explanation`, `source_url`, `as_of`. Invalid items are dropped and logged, never half-shipped.

```bash
npm run bank:encode -- questions/my-bank.json   # prints share URLs (inline + remote)
```

When a bank URL loads, the game presets itself: a **Custom** category chip preselected — labelled `Custom: {bank}` from the file or URL name (e.g. `Custom: demo-bank`; inline banks show just `Custom: inline`) — the bank's language, and a fitting default question count. Draw, recency and the 5-way shuffle behave exactly as with the built-in banks.

The language preset applies to the whole interface, not just the questions: loading an English bank while playing in Français switches the UI to English. That is by design, and the Language control on the start screen switches back.

## Weekly news questions

A Claude Code Desktop scheduled task on the owner's laptop writes about 10 English and 10 French Recent News questions every week and opens a pull request. The recipe it follows is [`.claude/commands/news-questions.md`](.claude/commands/news-questions.md). You can also run it by hand with `/news-questions` (e.g. `/news-questions count=5`).

**One-time setup**

1. Authenticate the GitHub CLI on the laptop for `github.com` (`gh auth login`), with push and pull-request rights on `erwangranger/quizzy`. The recipe reads the credentials from `gh` (or `GH_TOKEN` in the environment) and never prints them.
2. Confirm the preflight: `gh auth status` and `git ls-remote --heads origin` must both succeed under the same credentials the scheduled task inherits.
3. In the Claude desktop app's Code tab, go to **Scheduled** → **New task** → **Set up manually**:
   - Name: `quizzy-news`.
   - Schedule: weekly, Monday 09:00.
   - Advanced settings: **Only on this computer**. Local folder: this repo, with **Worktree** on so runs never touch your working copy.
   - Instructions: *Read `.claude/commands/news-questions.md` and follow it exactly.*
4. Click **Run now** once. Approve ("always allow") anything the committed `.claude/settings.json` allowlist doesn't cover, so later runs don't stall waiting for you.

Runs only fire while the app is open and the Mac is awake. A run missed in the last 7 days catches up once on wake or app start. To avoid missing runs, turn on Settings → This computer → System → **Keep computer awake**.

**Reviewing a PR**

1. Check each question against its source link (checklist: [`docs/REVIEWER-CHECKLIST.md`](docs/REVIEWER-CHECKLIST.md); `node scripts/bank_scan.mjs .` flags non-allowlisted source hosts). Edit wording in the pending files, and set `reviewed: true` on the ones to keep.
2. `npm run promote:pending`: reviewed questions move into their shipped bank (`questions/recent-news.json` / `questions/fr-recent-news.json` for news, `questions/course-materials_en.json` / `questions/course-materials_fr.json` for course material, `questions/general-knowledge_en.json` / `questions/general-knowledge_fr.json` for the nine general-knowledge categories). The run validates the post-promotion state in memory before writing anything, and a pending file is deleted only once every question in it was promoted; questions still awaiting review stay behind in the file. A reviewed question whose category and language have no shipped bank aborts the run with a non-zero exit and changes nothing.
3. Commit and merge. Unreviewed questions never ship. News questions older than 18 months drop out of play automatically.

The About panel shows the result as a news horizon per language (`news through 2026-12-11` in English, `actualités jusqu'au 2026-12-09` in French): the `as_of` of the newest shipped news question for that language. The horizon is the news-coverage signal. A horizon that stops moving week over week means the weekly pipeline has stalled, even while the general-knowledge banks keep changing; check the horizon first when news questions feel stale. Items that age past the 18-month cutoff still count toward it until fresher coverage replaces them, so a stalled pipeline shows up as an old date, not a hidden one.

**Course-material batches** (a deck or handout turned into a study quiz) follow the same review flow with the [`.claude/commands/course-questions.md`](.claude/commands/course-questions.md) recipe: give it a `source` (PDF path or URL), a `lang` and a `slug`, and it opens a PR of pending questions grounded strictly in that material, shipped under the **Course materials** category. No web search, no outside facts: the material is the only source.

## Contributing: secret scanning

A [pre-commit](https://pre-commit.com) hook blocks a commit whose **staged** changes contain a secret. CI scans the PR as well. Policy and rules: [`docs/SECRET-SCANNING.md`](docs/SECRET-SCANNING.md). Config: [`.pre-commit-config.yaml`](.pre-commit-config.yaml), [`.gitleaks.toml`](.gitleaks.toml), [`.gitleaks-baseline.json`](.gitleaks-baseline.json).

One-time setup, from the repo root:

1. **Install gitleaks 8.30.1** (the same version as CI). Download `gitleaks_8.30.1_linux_x64.tar.gz` (or the archive for your OS) from the [gitleaks releases](https://github.com/gitleaks/gitleaks/releases), check it against `gitleaks_8.30.1_checksums.txt`, and put `gitleaks` on your `PATH`. Confirm with `gitleaks version`, which must print `8.30.1`.
2. **Install pre-commit**: `pip install pre-commit` (or `pipx install pre-commit`). Confirm with `pre-commit --version`.
3. **Unset the old hook path, if you set it.** Earlier instructions used `git config core.hooksPath .githooks`. `pre-commit install` refuses to run while that is set, so run `git config --unset-all core.hooksPath` first.
4. **Install the hook**: `pre-commit install`. This writes `.git/hooks/pre-commit`.

Check it:

```sh
pre-commit run --all-files          # the commit hook on the staged index; passes with nothing staged
pre-commit run --hook-stage manual gitleaks-dir --all-files   # full working-tree scan
```

`pre-commit run --all-files` checks only what is staged, because it runs the same `--staged` scan as the commit hook. To scan every file in the working tree, use the manual `gitleaks-dir` stage above. Neither command scans git history; the CI job covers the PR commit range.

If a commit is blocked: remove the value, or read it from an environment variable or secret store. If it is a real secret, rotate it. Do not add it to the allowlist to get past the hook. Bypassing with `git commit --no-verify` is discouraged, and CI still checks the PR.

## Releases

Quizzy uses [Semantic Versioning](https://semver.org) (`MAJOR.MINOR.PATCH`, tags `vX.Y.Z`). The version, the date the question banks last changed and the per-language news horizon are shown at the top of the About panel, e.g. `v0.2.0 · questions updated 2026-10-23 · news through 2026-12-11 · 218 questions`. The horizon segment is hidden for a language with no news questions.

Versions are cut automatically by [release-please](https://github.com/googleapis/release-please) from [conventional commits](https://www.conventionalcommits.org) on `main`:

| Commit type | Effect (before 1.0) |
| --- | --- |
| `feat:` | minor bump (0.2.0 → 0.3.0) |
| `fix:` | patch bump (0.2.0 → 0.2.1) |
| `feat!:` / `BREAKING CHANGE:` | minor bump (major after 1.0) |
| `docs:`, `chore:`, `refactor:`, `style:`, `test:` | no release |

release-please keeps a "release PR" open that bumps `package.json` and writes `docs/CHANGELOG.md`. Merging it creates the tag and GitHub Release, and the normal deploy ships it. Squash-merged PR titles become the commit message, so write them as conventional commits. Weekly news questions are `chore(questions):`, so they never bump the version; what they move is the `news through` horizon on the About line (see [Weekly news questions](#weekly-news-questions)). The `questions updated` date keeps its own meaning: the date the question banks last changed, news coverage or not. The two are different signals and neither covers the other.

## Native iOS app (future, not implemented yet)

Quizzy is a static site: `npm run build` writes everything to `dist/`, and nothing needs a server (questions are bundled, and analytics is an optional client-side gtag). A native iOS wrapper would use [Capacitor](https://capacitorjs.com) to load that folder:

```bash
npm install @capacitor/core @capacitor/cli @capacitor/ios
npx cap init                          # set webDir to "dist"
npx cap add ios
npm run build && npx cap sync
npx cap open ios                      # opens the project in Xcode
```

The Vite `base` is `'./'` (relative asset paths), which works both on the GitHub Pages subpath and inside the Capacitor shell. Keep it that way; a Capacitor build would also work with `'/'`.

## Credits

Quizzy started life as a fork of [Christopher Murphy's open-source quiz app](https://github.com/Splode/open-trivia-app) — the original project was the starting point and the inspiration for this one. Credit where credit is due. It has since grown into a new app, going in a new direction of its own.

## License

MIT — see [LICENSE](./LICENSE) (upstream `LICENSE` kept, © 2018 Christopher Murphy).
