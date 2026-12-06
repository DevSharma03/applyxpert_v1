# ApplyXpert work log

> **APPEND-ONLY.** Never remove or rewrite earlier entries. When asked for a summary: read this whole file first, then add a new dated section at the very end (date, time, what, how, tools used, why).

---

## Entry 1: 2026-12-06 22:45 IST: Sprint S0 (Foundation) built, pushed to GitHub, first CI run fixed

### Goal
Build S0 (T-001 to T-009) from the planning docs, stop at the S0 exit criteria, get the repo on GitHub with CI green, then wait for approval before S1 (T-010 onward).

### How the work was run
- Followed `CLAUDE.md`: read `docs/context/CONTEXT.md`, then only the doc sections each task needs. Used `docs/tasks/TASKS.md` acceptance as the contract.
- One task, one owner agent from `.claude/agents/*` (`devops-deploy`, `backend-dev`, `ai-ml-engineer`, `db-architect`, `security-reviewer`), each briefed with files, acceptance and what not to touch. Tests were written first, then the smallest diff.
- Parallel only where files did not overlap. T-004 was held back until T-005 finished because both touch `apps/api/package.json` and the lockfile.
- I (the main session) re-verified each agent's work independently, did the bookkeeping (TASKS.md checkbox, `graph.json` status, STATUS.md line, ERRORS.md, docs) and made one commit per task.

### Environment findings (Phase 1)
- No blocking problems in the S0/S1 docs.
- Missing locally: pnpm (installed per-user with `npm i -g pnpm@10`, because `corepack enable` needs admin), Python 3.12 (using 3.13 locally as you chose; containers pin 3.12), Docker daemon was off (started Docker Desktop).
- Git repo created, first commit "chore: planning docs", `.gitignore` added.

### Tasks done (all marked `[x]` in TASKS.md)
| Task | Commit | What | Tools / why |
|---|---|---|---|
| T-001 | f1cf51e | pnpm workspace skeleton, root scripts, `scripts/check-skeleton.mjs` | Placeholder `gen:secrets`, `seed:admin`, `openapi:gen` fail on purpose until their tasks land |
| T-002 | 1cafc1c | `infra/docker-compose.yml`: networks edge / core (internal) / egress, hardened services, health stubs, Postgres 16 + pgvector, Redis with password, `.env.example`, `pnpm gen:secrets` | Verified `up --wait` healthy, core has no internet, only web and api published on loopback |
| T-003 | 7fa25de | GitHub Actions `ci.yml` with 9+ jobs, `.gitleaks.toml`, pre-commit hook | SHA-pinned actions; gitleaks CLI avoids any licence key; gitleaks proven to fail on a planted fake key |
| T-004 | cae5ee4 | Prisma 7 baseline: users, refresh_tokens, invites, profiles, audit_log; pgvector extension | Throwaway pgvector container for tests; `docs/04-database.md` updated for audit_log and invites.used_at |
| T-005 | ef07d63 | NestJS core: zod env, pino redaction, problem+json errors, `/healthz` `/readyz`, throttler, helmet, OpenAPI | vitest + swc instead of jest (Nest 12 is ESM-only); TS 6 inside apps/api because typescript-eslint rejects TS 7 |
| T-006 | c0e6158 | Invite-only auth: argon2id login, JWT + rotating refresh with reuse detection, CSRF, roles, admin invites, audit log, `pnpm seed:admin` | `@node-rs/argon2` (prebuilt, no build tools), `jose`; `security-reviewer` SIGN-OFF; its follow-ups fixed |
| T-007 | 56cebab | `pnpm openapi:gen`, generated TS types for web and worker, `openapi-drift` CI job | In-repo generator + `openapi-fetch`; `openapi-typescript` skipped (>1 MB, TypeScript peer clash) |
| T-008 | 45eb033 | FastAPI base: `/healthz`, `/v1` behind `X-Service-Token`, problem+json, JSON logs | `httpx2` dev dependency (published by the pydantic org; Starlette recommends it) |
| T-009 | 39120a6 | Skills + generators `new-nest-module`, `add-ats-adapter`, `add-mail-rule` | `.claude/skills/*`, `scripts/scaffold/*`, check script proves fail-then-pass |

### Security review result (T-006)
No Critical or High. Fixed Mediums and cheap Lows: admin routes re-read the role from the DB; malformed cookies give 401 not 500; 10 s refresh grace window so two tabs do not log each other out; JWT `iss`/`aud`; the four secrets must differ; concurrency tests for refresh and invite use. Accepted and documented: invite and refresh hashes are keyed with `JWT_REFRESH_SECRET`, so rotating it invalidates sessions and unused invites. Patterns added to `docs/05-security.md`.

### S0 exit check (real containers)
- `docker compose up` brought all 9 containers healthy.
- Found and fixed a real gap: the prod api image has no Prisma CLI, so a fresh stack had no tables. Added a one-shot `migrate` compose service (Dockerfile target `migrate`) that `api` waits for.
- Auth end to end on the real stack: seed admin; login; CSRF enforced (403 without token); bogus invite rejected; valid invite registers once, reuse rejected; non-admin gets 403 on invites; refresh rotates; replaying an old token revokes the family.
- Frozen modules: `infra.compose`, `db`, `ai.core`, `api.auth`, `api.core`.

### GitHub push and first CI run
- Remote: https://github.com/DevSharma03/applyxpert_v1 . `gh` is not installed and this session cannot open a browser sign-in, so you ran the first `git push -u origin main` yourself (Git Credential Manager). Later pushes work from here.
- First CI run (run 47673734192): 8 of 10 jobs red. Only gitleaks and audit-python passed. CI logs need authentication, so I read job and step names plus annotations from the public API and reproduced the failures locally in clean clones, including a Linux `node:22` Docker container.

| Failing job | Cause | Fix |
|---|---|---|
| lint, build, unit | `echo placeholder lint (web)` in web/worker scripts: unquoted `(` is a syntax error in Linux `sh`, fine in Windows cmd | Removed the parentheses |
| typecheck, openapi-drift | Prisma client is gitignored, so a clean checkout had no generated client | `postinstall: prisma generate` in `apps/api` |
| audit-node, trivy | `effect` <= 3.22.0 (GHSA-7589-6fvf-x4pw), pulled in by the Prisma CLI config | pnpm override `effect: ^3.22.1` (resolves 3.22.6). My first try `>=3.22.1` pulled effect 4.x and broke `prisma generate` |
| semgrep | `p/default` wants supply-chain settings; `shell:` in a scaffold script | `minimumReleaseAge: 10080`, `blockExoticSubdeps`, `trustPolicy: no-downgrade`, `.npmrc min-release-age=7`; `@swc/*` excluded from release age; `nosemgrep` with a reason on the scaffold spawn |

- Order matters: change the lockfile first, then enable `minimumReleaseAge`, otherwise re-resolution fails on packages younger than 7 days. Frozen installs are unaffected.
- Before pushing the fix (commit 74ac399) I ran lint, typecheck, build, test, `openapi:gen` (no drift), `check-ci` and `check-skeleton` in a clean Linux Node 22 clone: all passed. Also ran semgrep and trivy locally in Docker: semgrep's 5 findings fixed; trivy clean on the tracked files.
- Second CI run: 47677958792 on 74ac399. Result recorded below in the next entry once known.

### Open items
- Second CI run result not yet confirmed at the time of writing.
- Not verified: the GreenMail `test` profile image tag; digest pinning of images (TODO in `infra/README.md`).
- The in-repo OpenAPI generator only handles what the spec uses today; swap in `openapi-typescript` if the spec grows.
- `docs/context/ERRORS.md` has the CI failure entry; `STATUS.md` has a CI-FIX line.
- Next: S1 (T-010 LLM router first). Waiting for your go after CI is green.

### Memory
Saved two notes so later sessions follow your rules: summary.md is append-only; S0 state and next steps.

---

## Entry 2: 2026-12-06 22:46 IST: CI green on GitHub, S0 fully closed

- CI run 47677958792 (commit 74ac399): all 10 jobs passed: lint, typecheck, unit, build, openapi-drift, audit-node, audit-python, semgrep, trivy, gitleaks. This closes the last S0 exit criterion ("CI is green, including the secret scan").
- Checked by reading job conclusions from the public GitHub API (no `gh` CLI, CI logs need auth).
- Added this `summary.md` and committed it. Pushing it starts one more CI run (docs only).
- Next: S1, starting with T-010 (LLM router, owner `ai-ml-engineer`). Waiting for your go.
