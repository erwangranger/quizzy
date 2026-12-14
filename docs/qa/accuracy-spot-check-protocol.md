# Accuracy spot-check protocol (countersign) and takedown path

Adopted by PM triage 2026-12-13 on board card t_6a43ebff. This file is the countersign step of the GK grow-pool campaign (t_b5c4bfef): no `reviewed` flag flips to `true` without a qa receipt produced under this protocol. Runtime and ship-sync verification lives in `docs/qa/runtime-checklist.md`; this file covers facts, not deploys.

## Why this exists

- The app ships only `q.reviewed` questions (`src/questions/bundled.ts`). Whoever flips `reviewed: false` to `true` is the accuracy reviewer, and under the old wave mechanics the flipper was the wave worker checking its own promotion.
- The gate battery (`npm run validate:questions`, tests, build, `length_tell_audit.py`) checks schema, duplicates, and answer-length tells. None of it can check that an answer is true.
- A wrong fact ships with a Source link on the reveal screen, which lends the claim credibility it did not earn. This pool backs public conference demos; one wrong question costs more trust than ten right ones earn.
- The authoring briefs require each author to verify its own sources. Self-attestation is not independent verification. This protocol adds the independent pass.

## 1. Scope

- Applies to every batch staged as `questions/pending/gk-<category>-<lang>-b<N>.json` that a wave-promote is about to flip and promote.
- Batches already promoted before this protocol (waves 1-3, PRs #131, #146, #178) are covered retroactively: see section 7.

## 2. Trigger and cards

- When a wave-promote is assembled, the wave worker creates ONE spot-check card per batch in the wave, before touching any `reviewed` flag. Assignee `qa`, skills `quizzy-banks`.
- The card body must be self-contained (workers cannot see sibling context). It carries:
  - the batch file path, the PR that staged it, and the main sha it was staged at;
  - the batch's id prefix and count;
  - the wave PR number if one exists, otherwise the words "wave PR opens after receipts";
  - a pointer to this file as the procedure.
- Do NOT link the spot-check cards to the wave card as parents or children. A parent link would deadlock (children wait in todo until parents complete; here the wave must wait for the children). The ordering is procedural: the wave worker holds its PR until every spot-check card posts its receipt, and cites each receipt in the PR body (section 5).
- The spot-check verifies the batch as staged on main, not the author's claim about it.

## 3. Sampling rules

- Sample size: about 20 percent of the batch, rounded up, never below 6 questions (a 35-question batch samples 7; a 50-question batch samples 10).
- Publish the sample in the card's first comment BEFORE fetching any source (pre-registration: the sample is fixed before any source content is seen, so the receipt cannot be accused of cherry-picking).
- Stratify, in priority order:
  1. difficulty: proportional to the batch's own distribution, at least 1 per difficulty present in the batch;
  2. source domain: proportional, at least 1 non-wiki host when any exists (non-wiki citations carry more risk than the Wikipedia raw-wikitext route);
  3. id spread: never two consecutive ids unless a stratum forces it, and cover the file's full id range.
- After a rework (section 5), re-verify every fixed id PLUS a fresh sample of the same size drawn from questions not sampled the first time. Rework may not push unverified content through behind the fixed ids.

## 4. Verification procedure (per sampled question)

1. Fetch the source LIVE. A copy cached at authoring time is not evidence. Per-host recipes:
   - Wikipedia: `https://<lang>.wikipedia.org/w/index.php?title=<Page>&action=raw` (append `?action=raw` literally; a pre-encoded `%3F` requests a nonsense title and 404s). Follow `#redirect` / `#REDIRECTION` up to 3 hops, record the final title, and note the redirect in the receipt row. Lede claims often sit in the infobox rather than the prose; grep for a clean prose sentence when the first match lands in template noise.
   - Static doc sites and field manuals: fetch `<page-url>/index.md` (raw markdown; rendered-HTML extracts drop or mangle exact strings).
   - Bot-walled hosts (redhat.com 403s curl): browser with the pinned Chromium wrapper and a normal Chrome UA; save each page's text under `sources/` in the task workspace.
   - PDFs: extract text with pypdf first; raw grep fails on compressed streams.
   - Re-fetching a URL within one run: keep the LONGEST content seen per URL (a later refetch can return a cookie or JS-wall stub that overwrites a full page).
2. Hand-write assertion phrases per question BEFORE matching: the correct answer's distinctive fact, plus every checkable explanation specific (years, counts, names, quoted titles). Machine-assert every phrase as a substring of the saved page text (case-insensitive; strip `[[wikilinks]]` to their label; normalize `&nbsp;` and U+2019 to plain characters). A phrase that never matches fails its check; never eyeball-match.
3. The four checks:
   1. the correct answer is supported by the source AS WORDED;
   2. the explanation's specifics match the source (no figure only the author remembers);
   3. every distractor is genuinely wrong to the stem; a distractor the source also supports is a FAIL (broken question, not a style issue);
   4. the stem is not a claim the current page contradicts (current Wikipedia pages actively debunk common quiz facts; re-anchor the wording to the page or fail).
4. Verdicts:
   - PASS: all four checks hold on live evidence.
   - PARTIAL: only under the blessed criteria already ruled for this repo: a concept-term question whose cited link carries the stem's scenario and whose explanation attributes the term to a named academic source that says it; a paywalled source whose title or abstract itself carries the claim; a composite scenario standing on the academic source it cites. Record which rows are partial; the card's reviewer rules on them.
   - FAIL: any wrong fact, any equally-supported distractor, any contradicted explanation claim, any page-contradicted stem.
   - A source that walls every route (bot wall beyond the browser) is recorded as "unreachable, walls this environment": not a FAIL, but it counts against the sample's coverage and is listed in the receipt.
5. Twin check: when the sampled question has a mirrored twin in a sibling-language batch in the same wave (same fact, `-fr` infix id or same topic), run checks 3 and 4 against the twin's cited source too. A twin sharing the defect fails both batches.

## 5. Receipt and the flag flip

- Receipt artifact: a markdown table attached to the spot-check card, one row per sampled question: id, claim checked, verdict, evidence quote plus fetch route. Same shape as the pre-campaign accuracy review (t_25a675b3, `accuracy-review-2026-12-12.md`). Every quote is machine-verified against the saved page text before it enters the table.
- The card comment carries the countersign statement, one line, in this form:
  `Batch <file> countersigned at <staged main sha> (PR #N): sampled <ids>; <passed>/<sampled> PASS, <p> PARTIAL, 0 FAIL. Verdict: PASS.`
- A PASS verdict authorizes the flag flip for THIS batch only. A FAIL batch stays `reviewed: false` and is reworked on its batch card (fix or delete; non-keepers are deleted, never left `reviewed: false`).
- The wave worker:
  - must not open the wave PR until every batch in the wave holds a posted receipt;
  - flips `reviewed` to `true` only for batches with PASS receipts; `npm run promote:pending` is safe for the mixed state: it rewrites partially-reviewed pending files with the kept questions and never deletes unreviewed questions, and it exits non-zero if a reviewed question has no destination bank (verified in `scripts/promote-pending.mjs`);
  - cites each receipt in the wave PR body: batch file, spot-check card id, verdict, staged sha.
- The receipt does not re-run the structural gates (4 incorrect answers, option newlines, difficulty range, absolute source_url, id format). Those stay a 100 percent wave-wide check and remain the wave worker's job.
- Violation handling: a flag flip that reached main without a receipt (auto-merge checks CI, not receipts) gets a retroactive countersign from the shipped banks under this procedure, and any FAIL there routes through the takedown path. The violation is reported to the PM on the wave card, not absorbed silently.

## 6. Takedown path (wrong fact reported after ship)

Trigger: anyone (player report, countersign, later review) reports a shipped question as factually wrong.

1. Verify the report first, with the same procedure as section 4 (live fetch, assertion phrases, all four checks). No takedown on an unverified report; a report that fails verification is closed with the evidence quoted back to the reporter.
2. Confirmed wrong: a bank patch PR, branch `takedown/<id>` cut from current main:
   - Preferred: correct the question in place (re-anchor answer, stem, and explanation to what the source actually says) when the source supports a correction.
   - Otherwise: delete the question from `questions/general-knowledge_<lang>.json`. Deletion is the honest default when a correction would need new sourcing.
   - Update the count pins in `src/questions/questionBank.test.ts` (total and per-language) in the same PR.
   - Gates: `npm test`, `npm run validate:questions` at 0 warnings, `npm run build`. PR off main, never a direct push to main; a human merges it after green CI. Never enable auto-merge.
   - Check the mirrored twin (sibling language, same fact) in the same PR when one exists.
3. Fast lane: when the wrong fact is about to surface in a live demo, the PR may delete first and correct later (the correction re-enters through normal authoring as a new question). Both steps still go through PRs.
4. Ship verification: a PR merge does not ship the site; the live app updates only on the user-side GitHub sync. After that sync, follow `docs/qa/runtime-checklist.md` section B, and prove the removal by grepping the served bundle for a string only the old build contains. State the cache caveat in the receipt: players keep the old precache until they accept the service-worker update, so the wrong fact can resurface from cache after deploy; that is expected, not a failed takedown.
5. Ledger: one row per takedown on the campaign card (t_b5c4bfef): id, date, verdict, action (fixed or deleted), PR.

## 7. Transition

- Waves 1 (PR #131, 174 questions) and 2 (PR #146, 135 questions) promoted under the pre-protocol wave-internal spot-check (coordinator-executed, 1 in 5 per wave, 35 and 27 sampled). They are not re-opened by default; the takedown path and any future full-pool accuracy pass cover them.
- Wave 3 (PR #178, 255 questions) merged 2026-12-13 06:10:54 UTC, after the PM ruling made this protocol the countersign step, without per-batch receipts. Recommended handling: the wave worker spawns retroactive spot-check cards per section 2, sampled from the shipped banks (batch contents are recoverable from PR #178's file diffs). Until those receipts exist, holding the user-side GitHub sync for wave 3 keeps unverified facts from reaching players.
- Residual risk, stated plainly: the protocol verifies about 20 percent of each batch on live evidence. The unsampled 80 percent still rests on author self-attestation; the takedown path is the backstop for it, not a substitute for a full-pool pass. A full-pool accuracy review (the t_25a675b3 pattern, every question) is the right follow-up once the campaign closes.

## Effort budget

Remaining campaign volume after wave 3: en +136, fr +300 (436 questions to the 1030-per-language target). At 20 percent that is about 88 spot-checks, spread over the remaining waves; each is one live fetch plus phrase matching, a few minutes per question.
