# 03 Backend

`api` (NestJS) is the **gateway**: TLS-terminating proxy in front, auth, validation, throttling, REST, SSE, queue producers, and the only DB writer (with `worker`). `ai`, `latex` and `crawler` are internal and never reachable from outside. Calls to them carry a service token (`X-Service-Token`, rotated via env).

## Conventions
- Base path `/api/v1`. JSON. Errors are RFC 7807 `application/problem+json` with `code` (stable machine string).
- Auth: access JWT (15 min, cookie `ax_at`, path `/`) plus opaque rotating refresh token (cookie `ax_rt`, path `/api/v1/auth`, 30 d, stored as HMAC-SHA256 with `family_id`); both httpOnly, Secure, SameSite=Lax. CSRF double-submit: JS-readable cookie `ax_csrf` must equal header `X-CSRF-Token` on every non-GET call except `register` and `login`. Guards are global (Throttler, JwtAuth, Csrf, Roles); only `@Public()` routes skip auth: `/auth/register|login|refresh`, `/healthz`, `/readyz`. `/api/docs` is served outside production only. Register and login return `{user}` and set the cookies; `logout` returns 204. Invite codes are shown once at creation and stored as HMAC. Auth failures use codes `invalid_credentials`, `invalid_session`, `registration_failed`, `csrf_failed`, `forbidden`. Audit actions: `register`, `login_ok`, `login_fail`, `refresh_reuse`, `logout`, `invite_create`, `invite_revoke`; `ip_hash` is HMAC(`APP_MASTER_KEY`, ip). Revoking an invite deletes it if unused.
- Pagination: cursor (`?cursor=&limit=`), default 25, max 100. Filtering through query params; sorting via `sort=-score`.
- Idempotency: `Idempotency-Key` header on `POST /apply/runs`, `/mail/sync`, `/resumes` (upload).
- Long work returns `202 {jobId}` and emits SSE events.
- Throttle: global 120 req/min/user; stricter on login/register/refresh (`AUTH_RATE_LIMIT_PER_MIN`, default 10/min/IP), sync (6/h/connection), apply (daily cap config).

## Modules {#modules}
| Module | Responsibility | Depends on | Produces/consumes |
|---|---|---|---|
| `core` | config (zod env), pino + redaction, problem filter, health, throttler, helmet, OpenAPI | none | none |
| `auth` | register (invite code), login, refresh rotation + reuse detection, logout, `/me`, admin invites, first-admin seed | db | none |
| `profile` | master profile (JSON Resume), preferences, work authorization | resumes | none |
| `resumes` | upload, parse, versions, render, ATS check, tailor, variants | ai, latex | `resume-parse`, `resume-render` |
| `templates` | system and custom LaTeX templates, validation | latex | none |
| `jobs` | postings, search, import-by-URL, save/ignore, ingest, freshness | ai, crawler | `job-ingest`, `job-embed`, `crawl-dispatch` |
| `matching` | per-user ranked matches, explanations | jobs, ai | `match-refresh` |
| `applications` | tracker, events timeline, status machine, stats | jobs | none |
| `apply` | apply runs, question review, approve, caps, kill switch | applications, answers, worker | `apply-run` |
| `answers` | answer bank with embedding match, sensitive flags | ai | none |
| `mail` | connections (encrypted creds), sync, messages, corrections | worker, ai | `mail-sync`, `mail-classify` |
| `notifications` | in-app notifications, SSE hub | all | `notify` |
| `system` | LLM health proxy, crawl status, export/delete, retention | ai | `retention-sweep` |

## Endpoints {#endpoints}
**Auth/me:** `POST /auth/register` · `POST /auth/login` · `POST /auth/refresh` · `POST /auth/logout` · `GET /me` · `GET /me/export` · `DELETE /me` · **Admin:** `POST /admin/invites` · `GET /admin/invites` · `DELETE /admin/invites/:id` (first admin is created by `pnpm seed:admin` from `ADMIN_EMAIL`/`ADMIN_PASSWORD` env, then those vars are removed)

**Profile:** `GET|PUT /profile` · `GET|PUT /profile/preferences` (roles, locations, work modes, salary, work authorization by country, notice period) · `POST /profile/import` (from a resume)

**Resumes:** `POST /resumes` (upload) · `GET /resumes` · `GET|PUT|DELETE /resumes/:id` · `POST /resumes/:id/render {templateId}` → 202 · `GET /resumes/:id/pdf` · `POST /resumes/:id/ats-check {jobId? | jdText?}` · `POST /resumes/:id/tailor {jobId | jdText}` → variant + diff · `POST /resumes/variants/:id/accept` · `GET /templates` · `POST /templates` (custom LaTeX, validated)

**Jobs/matches:** `GET /jobs` (q, remote, country, seniority, source, postedAfter) · `GET /jobs/:id` · `POST /jobs/:id/save` · `POST /jobs/:id/ignore` · `POST /jobs/import-url {url}` · `GET /matches` · `POST /matches/refresh`

**Applications:** `GET|POST /applications` · `GET|PATCH /applications/:id` · `POST /applications/:id/events` · `GET /applications/stats`

**Apply:** `POST /apply/runs {jobId, resumeId}` · `GET /apply/runs` · `GET /apply/runs/:id` · `PUT /apply/runs/:id/answers` · `POST /apply/runs/:id/approve` · `POST /apply/runs/:id/cancel` · `POST /apply/kill-switch` · `GET /apply/limits`

**Answer bank:** `GET|POST /answers` · `PUT|DELETE /answers/:id`

**Mail:** `POST /mail/connections` · `GET /mail/connections` · `POST /mail/connections/:id/test` · `DELETE /mail/connections/:id` · `POST /mail/sync` · `GET /mail/status` · `GET /mail/messages` · `PATCH /mail/messages/:id` (correct label, which is also a training label)

**Notifications/system:** `GET /notifications` · `POST /notifications/:id/read` · `GET /events` (SSE) · `GET /system/llm-health` (admin) · `GET /system/crawl-status` (admin) · `GET /healthz` · `GET /readyz`

**Internal (service token only, not routed publicly):** `POST /internal/jobs/ingest` · `GET /internal/crawl/sources?due=1` · `POST /internal/crawl/runs/:id/complete` · `POST /internal/llm-calls`

## AI service contract (`ai`, `/v1`, internal)
`POST /resume/parse` · `/resume/tailor` · `/ats/parse-check` · `/ats/match` · `/embed` · `/jobs/normalize` · `/jobs/eligibility` · `/match/score` · `/mail/classify` (batch) · `/apply/map-fields` · `/apply/answer-batch` · `/llm/complete` (generic via router) · `GET /llm/health`. Every endpoint accepts batches where it makes sense and returns per-item `{id, result|error}`.

## Queues {#queues}
| Queue | Producer | Consumer | Notes |
|---|---|---|---|
| `resume-parse` | resumes | worker | timeout 60 s |
| `resume-render` | resumes | worker→latex | timeout 30 s |
| `job-ingest`, `job-embed` | internal ingest | worker→ai | chunks of 64 |
| `match-refresh` | jobs, profile | worker→ai | per user, debounced |
| `crawl-dispatch` | scheduler | worker→crawler | tiered cron |
| `mail-sync`, `mail-classify` | mail | worker | concurrency 1 per connection |
| `apply-run` | apply | worker | concurrency 1 per user, global 2 |
| `notify` | any | api | fan-out to SSE |
| `retention-sweep` | scheduler | worker | nightly |

Defaults: attempts 3 with exponential backoff; dead-letter queue visible in `/system`; jobs idempotent by `jobKey`.

## SSE events (`GET /events`)
`mail.sync.started|progress|completed|failed` · `mail.connection.needs_attention` · `apply.run.updated` · `apply.question.needs_review` · `job.matches.updated` · `resume.render.done` · `system.llm.degraded`. Payload: `{type, ts, ref, data}`. The client resumes with `Last-Event-ID`.

## State machines {#state-machines}
**Application:** `saved → applying → applied → acknowledged → screening → interview → offer`; terminal: `rejected | withdrawn | ghosted | closed`. Any state can move to a terminal state. Sources of transitions: user, apply worker, mail classifier (a mail-driven change records `source=mail, evidence`). Mail never moves status backwards, and never overrides a user-set terminal state.

**Apply run:** `queued → scouting → awaiting_answers → ready_for_review → approved → filling → verifying → submitting → submitted`; side states `blocked(human_required|form_changed|login_required)`, `failed`, `cancelled`. Only `approved` enters `filling`. The kill switch moves every non-terminal run to `cancelled`.

**Mail connection:** `pending → connected ⇄ syncing`; `connected → degraded` (transient errors, auto-retry) `→ connected`; any `→ needs_attention` (auth error) `→ reconnecting → connected`. `needs_attention` blocks syncing and shows UI actions.

**Match:** `new → seen → saved | ignored → applied`. Ignore and save are training feedback.

## Feature → service mapping
| Feature (original brief) | Backend modules | AI/other services | Worker/queue |
|---|---|---|---|
| 1 Auto-apply | apply, answers, applications | ai.apply (mapper, answer-batch) | worker.apply, `apply-run` |
| 2 ATS score | resumes | ai.resume (parse-check, match) | none |
| 3 LaTeX builder | resumes, templates | ai.resume (tailor), latex | `resume-render` |
| 4 Gmail/mail tracking | mail, applications, notifications | ai.mail | worker.mail, `mail-sync` |
| 5 Job search + match | jobs, matching | ai.jobs, crawler | `job-ingest`, `match-refresh` |
| 6 Dashboard | applications (stats), matches, system | none | none |
| 7 Extras | answers, notifications, import-by-URL, export | various | various |
