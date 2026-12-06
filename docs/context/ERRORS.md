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
