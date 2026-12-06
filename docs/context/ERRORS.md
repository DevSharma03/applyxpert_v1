# ERRORS (solved problems; grep here before debugging)

Format: `E-nnn | symptom | root cause | fix | files | date`

## Real entries
_None yet._

## Anticipated gotchas (verify, then move into Real entries if you hit them)
- **G-01** Gmail IMAP login fails: the account needs 2-step verification plus an **app password**. Workspace admins can block it. Show the "needs attention" banner with this hint.
- **G-02** If Gmail OAuth is ever used: apps in *Testing* mode get refresh tokens that expire after about 7 days, so the reconnect flow must handle it.
- **G-03** Prisma can't model `vector(384)` natively. Use `Unsupported("vector(384)")` and raw SQL for inserts, similarity queries and the HNSW index.
- **G-04** Free LLM tiers return 429 or change model names without notice. The router must treat unknown-model 404s like a failure, and the provider config is YAML, not code.
- **G-05** Chromium in Docker needs `shm_size: 1gb` (or `--disable-dev-shm-usage`) or pages crash.
- **G-06** Scrapy and Playwright inside the same container fight over the event loop. Keep crawl rendering in a separate pool or use `scrapy-playwright` with its reactor setting.
- **G-07** LaTeX special characters (`& % $ # _ { } ~ ^ \`) in resume text break compiles. Always escape in the renderer, never in the template.
- **G-08** IMAP `UIDVALIDITY` changes invalidate stored UIDs. Re-sync from the date window and dedupe by `Message-ID`.

## api image build: `Cannot find module .../typescript/bin/tsc`
- Cause: no root `.dockerignore`, so host `apps/api/node_modules` (pnpm symlinks) was COPYed over the container install.
- Fix: root `.dockerignore` excluding `**/node_modules`, `.env`, `.git`, `services`, `docs`.
- Files: .dockerignore, apps/api/Dockerfile

## Fresh stack: api healthy but every auth call fails (no tables)
- Cause: prod api image has no Prisma CLI, nothing applied migrations on `compose up`.
- Fix: one-shot `migrate` compose service (Dockerfile target `migrate`), api `depends_on: migrate: service_completed_successfully`; check-compose exempts `restart: "no"` jobs from the healthcheck rule.
- Files: apps/api/Dockerfile, infra/docker-compose.yml, scripts/check-compose.mjs

## First GitHub CI run: 8 of 10 jobs red (lint, build, unit, typecheck, openapi-drift, audit-node, semgrep, trivy)
- Causes: (1) `echo placeholder lint (web)` in web/worker scripts: unquoted `(` is a syntax error in Linux `sh`, fine in Windows cmd. (2) Prisma client is gitignored, so typecheck/openapi-drift on a clean checkout had no `./generated/client.js`. (3) `effect` <=3.22.0 (GHSA-7589-6fvf-x4pw) via prisma>@prisma/config: audit-node and trivy. (4) semgrep p/default wanted pnpm/npm supply-chain settings and flagged `shell:` in scaffold check.
- Fixes: parenthesis-free placeholder scripts; `postinstall: prisma generate` in apps/api; pnpm override `effect: ^3.22.1` (NOT `>=`: that resolved effect 4.x and broke `prisma generate`); `minimumReleaseAge`, `blockExoticSubdeps`, `trustPolicy: no-downgrade`, `.npmrc min-release-age=7`, `@swc/*` excluded from release age; `nosemgrep` with reason on the scaffold spawn.
- Note: change the lockfile BEFORE enabling minimumReleaseAge; with it on, re-resolution fails on packages published < 7 days ago. Frozen installs are unaffected.
- Lesson: reproduce CI locally in a clean clone on Linux (`docker run node:22`) before pushing.
- Files: apps/{web,worker,api}/package.json, pnpm-workspace.yaml, .npmrc, scripts/scaffold/check-scaffold.mjs

## ai container crash-loop: `ModuleNotFoundError: No module named 'httpx2'`
- Cause: router code (T-010) imports httpx2 at runtime but it was only in requirements-dev.txt; pytest passed, image failed.
- Fix: httpx2 moved to requirements.txt. Lesson: after adding a runtime import, run the real container, not just pytest.
- Files: services/ai/requirements.txt, requirements-dev.txt

## api image build failures after CI hardening (postinstall prisma generate; minimumReleaseAge on `pnpm deploy`)
- Cause: `postinstall: prisma generate` runs during `pnpm install` before the prisma schema is COPYed; `pnpm deploy` re-resolves and hit minimumReleaseAge (vite < 7 days).
- Fix: Dockerfile install uses `--ignore-scripts` (build script runs prisma generate anyway); deploy step passes `--config.minimumReleaseAge=0` (lockfile-pinned; CI install still enforces the age rule).
- Files: apps/api/Dockerfile

## New CI jobs red on first run: ruff format drift (latex) and `docker compose config` on a fresh checkout
- Cause: services/latex was never run through `ruff format` (8 files drifted); `env_file: [.env]` on api made `docker compose config` fail wherever infra/.env does not exist (CI, fresh clones).
- Fix: `ruff format` on services/latex; `env_file: [{ path: .env, required: false }]` (the `${VAR:?run pnpm gen:secrets}` guards still fail fast with a hint).
- Lesson: a check that only runs on your machine proves little; run it in a fresh clone/container before adding it to CI.
- Files: services/latex/**, infra/docker-compose.yml

## CI run with 0 jobs (conclusion failure) after editing ci.yml
- Symptom: run `failure`, `total_count: 0` jobs. Cause: invalid workflow YAML (a literal newline inside `$'...'` in a `run: |` block, written by a script whose escape was swallowed).
- Fix: avoid backslash escapes in generated YAML; use `tr -s '[:space:]' '|'`. Validate with `python -c "import yaml;yaml.safe_load(open('.github/workflows/ci.yml'))"` before pushing.
- Files: .github/workflows/ci.yml
