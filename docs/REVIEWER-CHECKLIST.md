# Reviewer checklist: pending questions

Use this when you review a PR that adds questions under `questions/pending/`. Check each question against its source link before you set `reviewed: true`.

The scanner (`node scripts/bank_scan.mjs .`) raises an advisory `HOST-NOT-ALLOWLISTED` flag when a `source_url` host is not in `scripts/source-host-allowlist.json`. The flag does not block promotion. It tells you where to look harder.

For each question:

- [ ] **Source cites the article.** Confirm the `source_url` is the article the question is based on. Open it.
- [ ] **Host is correct for that article.** Confirm the host is the real outlet or primary source for the article, and not a mirror, aggregator, or lookalike domain.
- [ ] **Content matches the answer.** Confirm the article states the fact, and that `correct_answer` matches it. Check the `as_of` date if the question is `recent-news`.
- [ ] **Record the decision.** Set `reviewed: true` to keep the question, or edit or drop it. Note any `HOST-NOT-ALLOWLISTED` flag you accepted in the PR description.

If a host should be on the allowlist for good, add it to `scripts/source-host-allowlist.json` in a separate reviewed change. Add exact hostnames only.
