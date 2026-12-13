# Secret scanning

quizzy scans for committed secrets with **gitleaks 8.30.1** in two places:

| Where | What it scans | Blocks? |
|---|---|---|
| Pre-commit hook (`.githooks/pre-commit`) | Staged changes only | Yes, the local commit |
| CI job (`.github/workflows/secret-scan.yml`) | Commits in the PR (`base..head`); full history on manual runs | Yes, the PR check fails |

Why gitleaks: single static binary, mature default ruleset, supports a committed config,
a baseline file, and staged-change scanning. Chosen in the scope of t_f5f225ee (origin:
security finding I1, t_5e2b1741). No existing scanner was installed on the host.

## Install (once per clone)

**Preferred: the pre-commit framework.** Follow "Contributing: secret scanning" in the README
(`.pre-commit-config.yaml`, gitleaks pinned to 8.30.1). Do not combine it with the older
`core.hooksPath` method below: `pre-commit install` refuses to run while `core.hooksPath` is set.

The steps below are the older method, using `.githooks/pre-commit` directly:

1. Install gitleaks **8.30.1**. Official releases: https://github.com/gitleaks/gitleaks/releases
   For linux_x64 the archive is `gitleaks_8.30.1_linux_x64.tar.gz`, SHA-256
   `551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb`
   (from `gitleaks_8.30.1_checksums.txt`). Verify the checksum, then put `gitleaks` on `PATH`.
2. Enable the hook:
   ```sh
   git config core.hooksPath .githooks
   ```
3. Check it works: `gitleaks version` should print `8.30.1`.

If gitleaks is missing, the hook blocks the commit and says so. Use `git commit --no-verify`
only with a reason. CI still scans the PR.

## Configuration

- `.gitleaks.toml` extends the gitleaks default ruleset (`useDefault = true`) and adds one
  rule, `generic-secret-assignment-entropy`. It flags secret-like names (`token`, `password`,
  `api_key`, …) assigned a value with Shannon entropy ≥ 3.5. It overlaps with the default
  `generic-api-key` rule, so one value can produce two findings. This is expected.
- Allowlist: only placeholder stopwords (`changeme`, `your-api-key-here`, `xxxxxxxx`) and an
  empty commit list. No path allowlist. Add an entry only after triage, with the commit SHA
  and the reason, and keep it narrow.
- `.gitleaks-baseline.json` holds known historical findings that are triaged but not yet fixed.
  It is currently `[]` because the full-history scan found nothing (see the t_f5f225ee report).
- CI reads `.gitleaks.toml` and the baseline from the **base branch**, not the PR head. A PR
  cannot weaken the rules or hide findings by editing them.

## Handling a finding

1. Do not paste the secret into an issue, PR or chat. Report the file and commit.
2. If the value is real, **rotate it first**. Removing it from git does not make it safe.
3. Remove it from the working tree. For history, decide with the maintainer whether to rewrite.
4. Only add it to the baseline after triage, and record why.

## Testing the setup

Use synthetic fake values only. Never commit a real secret to test the scanner. Example:
```sh
gitleaks dir . --config .gitleaks.toml --no-banner --redact
```
