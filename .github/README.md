# CI

`workflows/ci.yml` runs on PRs and pushes to main: lint, typecheck, unit, build, gitleaks, semgrep, trivy fs, pnpm audit, pip-audit. `permissions: contents: read`; no secrets used.

- gitleaks runs as a checksum-verified CLI binary (no licence key). Config: `/.gitleaks.toml`.
- pip-audit skips until `services/**/requirements*.txt` exist.
- semgrep installed via pip (`p/default` ruleset, metrics off).
- Check workflow rules locally: `node scripts/check-ci.mjs`.

## Pinned actions
All actions are pinned to full commit SHAs (verified against the GitHub releases API on 2026-12-06): checkout v7.0.1, setup-node v7.2.0, setup-python v7.1.0, trivy-action v0.36.0. TODO-pin: none.

## Local pre-commit hook
`git config core.hooksPath scripts/hooks` (needs `gitleaks` on PATH, else it skips with a note).
