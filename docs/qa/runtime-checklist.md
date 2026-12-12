# QA runtime checklist

Procedures distilled from the QA runtime passes this arc (PR #28 launch demos, #30/#31 trim
verification, #33 custom-deck parity). Any agent or human reproduces the runtime lane
identically by following these steps. Mechanical execution may be delegated to sub-agents
with fixed output schemas; the verdict stays with the named QA agent.

## 0. Environment preamble (mandatory before ANY runtime check)

1. Serve the exact commit under test: fresh worktree at the head SHA, link the clone's
   `node_modules` in, `npm run build`. Never test a build you cannot name by SHA.
2. Serve on a FRESH ORIGIN (a port no earlier check used). Cross-origin state cannot leak;
   same-origin state always can.
3. Bust service workers on arrival: unregister every registration, delete every
   CacheStorage key (currently `workbox-precache-v2-*`, `google-fonts-cache`,
   `google-fonts-webfonts`). The names are hints, the rule is delete-every-key; they
   evolve with the PWA config (the gstatic font-binary cache was added later, and the
   precache list also carries woff2 binaries now). The PWA re-arms its
   service worker after EVERY rebuild; a skipped bust silently serves the previous bundle.
   This produced two false trim verdicts in one session (played rounds displayed old
   answers while the served bytes were already new).
4. `localStorage.clear()` before every flow. A persisted save hijacks the start flow
   ("Reprendre la partie") and the UI language persists; for a deterministic English pass,
   clear storage and click the "English" button.

## A. Runtime parity check (custom-deck / Starter changes)

1. Confirm the collapsed/default state in the DOM before any interaction (panel element
   absent, toggle `aria-expanded=false`).
2. Load the deck through EACH UI input:
   - Paste: fill the textarea with the exact served bytes (`fetch('/<bank>.json')`, set
     `.value`, dispatch an `input` event). Hand-pasted strings invite unicode drift.
   - File picker: inject a `File` via `DataTransfer` and dispatch `change`.
3. After Load deck: confirm the "Loaded N questions" state and that the custom category
   is auto-selected and STABLE (`aria-pressed=true` on two reads 2s apart).
4. Start with NO category interaction, then confirm the round runs the custom deck via
   the saved-game question ids (`bank-XXXX` format), not the bundled pool.
5. Play a full question: correct answer accepted, reveal and explanation render, and the
   Source link href equals the bank's `source_url` for that question.
6. Repeat steps 4 and 5 with `?bank=<same file>` and compare: id format, reveal behavior,
   Source link.
7. Install `error` + `unhandledrejection` hooks at page load; both arrays must be empty at
   every checkpoint.
8. Known traps:
   - Vue DOM updates are async: never read state in the same JS block as the click; wait
     for a flush first. Stale synchronous reads turned a working toggle into a false bug
     report during the #33 check.
   - Option buttons carry letter prefixes ("D\n...") and are disabled after answering.
   - Reveal markers are localized: "Correct answer" (EN) vs "Bonne réponse" (FR).
   - French text never matches hand-typed ASCII literals (U+2019 apostrophes, guillemets):
     compare by hash or by short prefix only.
   - Hidden/background tabs silently no-op clicks: bring the tab to front and drive input
     via CDP mouse events.

## B. Sync verification (live GitHub Pages site, after each sync)

1. Fetch the served `index.html` FIRST. Confirm the referenced bundle is not the
   previously stale one (that name advances with each fix; it was `index-Bt9fTi0R.js`
   when this rule was written), then grep a marker only the new build carries inside
   the referenced `index-*.js`: the launcher string the latest launcher change
   touched. A string the change added must be present; a string it removed must be
   absent (the kserveR bank left the launcher, so a served bundle still listing
   "kserveR (R models on OpenShift AI)" is stale). Never cross-compare asset hashes
   across environments: build hashes are environment-dependent; grep the marker in
   the bundle the served HTML references.
2. Bust service workers and caches on the live origin, reload, then hash-compare served
   bytes: `curl <site>/<bank>.json | sha256sum` against
   `git show <main-SHA>:public/<bank>.json | sha256sum`.
3. About click-through for every launcher bank (never raw `?bank=` URLs as the only
   path), one played round per bank, Source link equals `source_url` for every played
   question.
4. The pool (`questions/` at the repo root) has no static URL: `import.meta.glob` inlines
   it into the app bundle (verified at `a7e6aea3`: no `dist/questions/` in the build
   output, pool stems and ids greppable inside `dist/assets/index-*.js`). Verify it by
   playing one DEFAULT-game round (no `?bank=`, no launcher) and confirming the served
   question's stem and id match the pool files at the verified tip. A stale bundle means
   the default game plays stale content with no per-file hash check to catch it.
5. Use a clean browser profile for the PWA caveat: a stale precache serves the old
   bundle with zero visual indication.

## C. Receipt format

Verdicts use exactly three words: PASS, PASS-with-notes, FAIL (with the blocking reason).
Every runtime receipt carries one line `runtime items: <done | N/A + reason | pending>`.
A merge-ready verdict with pending runtime items is not merge-ready.

## D. Length-tell audit scope (pending batches)

The shipped gate (validate lane) audits `public/` and `questions/` only; discovery is
non-recursive and path-based, so files sitting in `questions/pending/` stay out of the
shipped gate while they remain drafts there. Any PR that promotes pending files into the
shipped scope carries a full gate at both bars, with the audit pointed at the pending
path explicitly at promotion time:

    python3 scripts/length_tell_audit.py --both questions/pending

No code change is needed; the tool already accepts any path.
