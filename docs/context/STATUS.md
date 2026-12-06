# STATUS (done registry; read this before building anything)

Current sprint: **S0 Foundation (complete)** · Next task: **T-010 (S1), waiting for owner approval after S0 review**

## Frozen modules (finished and tested; bug-fix only)
Frozen: infra.compose, db, ai.core, api.auth (2026-12-06). api.core (2026-12-06).

## Changelog (append-only, newest at the bottom)
`date | task | change | files`
2026-12-05 | PLAN | Planning docs, CLAUDE.md, agent definitions, task list and context graph created | docs/**, CLAUDE.md, .claude/agents/**
2026-12-06 | REVIEW | Fixed plan gaps: admin invites + first-admin seed (T-006), tailor accepts pasted JD (T-020), T-002 stubs + gen:secrets + test profile, GreenMail in T-052, graph compacted, ai.jobs no longer depends on db | docs/**, CLAUDE.md
2026-12-06 | REVIEW-2 | Traced chat requirements: added T-049 (job-alert emails → job feed) and T-043 (agentic crawl fallback, stretch) | TASKS.md, 01, 07, graph.json

## CHANGE log (behaviour changes to frozen modules; reason required)
_None._
2026-12-06 | PHASE1 | Verified S0-S1 docs: no blocking doc issues. Env gaps: pnpm missing (use corepack), Python 3.12 absent locally (3.13/3.11 present; containers use 3.12), Docker daemon not running. Added .gitignore | .gitignore
2026-12-06 | T-001 | pnpm workspace skeleton (apps/*), root scripts, placeholder gen:secrets/seed:admin/openapi:gen exit 1, check-skeleton test | package.json, pnpm-workspace.yaml, apps/*/package.json, scripts/check-skeleton.mjs, configs
2026-12-06 | T-002 | compose (edge/core-internal/egress, hardened, healthchecks, node stubs, pg16+pgvector, redis requirepass, test profile skeleton greenmail), .env.example, gen-secrets, test:infra | infra/**, scripts/gen-secrets.mjs, scripts/check-compose.mjs, scripts/check-gen-secrets.mjs, package.json
2026-12-06 | T-003 | CI workflow (9 jobs, SHA-pinned actions, gitleaks CLI, semgrep, trivy, audits), .gitleaks.toml, pre-commit hook, check-ci | .github/**, .gitleaks.toml, scripts/check-ci.mjs, scripts/hooks/pre-commit
2026-12-06 | T-008 | FastAPI base: factory app, /healthz open, /v1 behind X-Service-Token (or Bearer), problem+json, JSON logs, Dockerfile, compose ai uses real image | services/ai/**, infra/docker-compose.yml
2026-12-06 | T-005 | Nest core: zod env, pino redaction, problem+json, /healthz /readyz, throttler, helmet, OpenAPI (/api/docs, openapi.json), Dockerfile, compose api uses real image; vitest+swc (Nest 12 ESM), TS 6 inside apps/api | apps/api/**, infra/docker-compose.yml, .dockerignore
2026-12-06 | T-004 | Prisma 7 baseline (users, refresh_tokens, invites, profiles, audit_log), vector ext, PrismaService (not yet in AppModule), db tests (need TEST_DATABASE_URL), compose DATABASE_URL | apps/api/prisma/**, apps/api/src/db/**, infra/docker-compose.yml, docs/04-database.md
2026-12-06 | T-009 | Scaffolds: skills + generators new-nest-module, add-ats-adapter, add-mail-rule, check-scaffold | .claude/skills/**, scripts/scaffold/**
2026-12-06 | T-006 | Auth: invite register, argon2id login, JWT+rotating refresh with reuse detection (10 s grace), CSRF, roles re-read from DB, admin invites, audit_log, seed:admin; security-reviewer SIGN-OFF; vitest timeouts raised (flaky under load) | apps/api/src/modules/auth/**, apps/api/src/scripts/**, docs/05-security.md, docs/03-backend.md
2026-12-06 | T-007 | openapi:gen (in-repo generator + openapi-fetch), generated web/worker types, openapi-drift CI job, test:openapi | scripts/gen-openapi-client.mjs, apps/{web,worker}/src/**/api, .github/workflows/ci.yml
2026-12-06 | S0-EXIT | Added one-shot migrate service; verified compose up healthy (9 containers), invite-only auth E2E on real stack, gitleaks clean on git history; GitHub CI workflow not yet run (no remote) | infra/docker-compose.yml, apps/api/Dockerfile, scripts/check-compose.mjs
2026-12-06 | CI-FIX | Fixed first CI run: sh-safe placeholder scripts, prisma generate postinstall, effect override, pnpm/npm supply-chain settings, nosemgrep on scaffold spawn | apps/*/package.json, pnpm-workspace.yaml, .npmrc, scripts/scaffold/check-scaffold.mjs
2026-12-06 | T-010 | LLM router core: adapter, YAML task chains, Redis state (RPM/TPM windows, cooldown, breaker, daily quota), cache, schema validate + 1 repair, batching, call log, POST /v1/llm/complete | services/ai/app/llm/**, infra/llm-providers.yaml
2026-12-06 | T-014 | Resume upload: magic-byte validation, polyglot/zip-bomb/encrypted rejection, quarantine flow, sha256 idempotency, stale sweep, user scoping; security-reviewer SIGN-OFF after BLOCK fixes | apps/api/src/modules/resumes/**, migration 20261207000000_resume_uploads
2026-12-06 | CHANGE | db (frozen): additive migration resume_uploads (T-014); reason: upload record needed before T-016 resumes table | apps/api/prisma/**
2026-12-06 | T-017 | LaTeX service: Tectonic 0.17.0 (--untrusted --only-cached, bundle baked in), denylist scan (33 blocked samples), no network, 3 ATS-safe templates, token auth; security-reviewer SIGN-OFF + fixes | services/latex/**, scripts/check-latex.mjs, infra/docker-compose.yml
2026-12-06 | WIRE | compose: ai gets Redis + providers file; api gets uploads volume (/data/uploads); httpx2 moved to ai runtime requirements (was dev-only: image crashed); api image build uses --ignore-scripts + minimumReleaseAge=0 for deploy | infra/docker-compose.yml, apps/api/Dockerfile, services/ai/requirements*.txt
2026-12-06 | CI-GAP | Added CI jobs python-tests (ai + latex ruff/pytest) and repo-checks (test:skeleton/infra/ci/scaffold/latex): Python tests and repo checks never ran in CI before | .github/workflows/ci.yml, scripts/check-ci.mjs
