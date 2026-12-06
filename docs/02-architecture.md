# 02 Architecture

## System diagram
```mermaid
flowchart LR
  U["Browser"] --> W["web (Next.js)"]
  W -->|"/api rewrite"| A["api (NestJS gateway)"]
  A --> PG[("Postgres + pgvector")]
  A --> R[("Redis")]
  A -->|"service token"| AI["ai (FastAPI)"]
  A --> L["latex (Tectonic)"]
  A -->|"enqueue"| Q{{"BullMQ"}}
  Q --> WK["worker (mail sync, apply, jobs)"]
  WK --> AI
  WK -->|"IMAP"| MB[("Mailbox")]
  WK -->|"Playwright"| ATS[("Career pages")]
  C["crawler (Scrapy)"] -->|"/internal/jobs/ingest"| A
  C --> WEB[("ATS APIs, sitemaps, pages")]
  AI --> LLM[("Groq, Gemini, OpenRouter, NVIDIA")]
```

## Principles
- **P1** One public entry: `api`. Everything else sits on a private network.
- **P2** `api` + `worker` own Postgres (D-003). Python services are stateless.
- **P3** Cascade: deterministic → local ML → LLM; LLM calls are batched, cached and logged (R2).
- **P4** Async by default: anything over ~1 s becomes a BullMQ job, and the UI follows via SSE.
- **P5** Failures degrade, not wipe: keep data, mark state, tell the user, offer a fix.
- **P6** Contract-first: OpenAPI for `api`; Pydantic schemas for `ai /v1`; generated clients.
- **P7** Everything runs from one `docker compose up`.

## Services
| Service | Tech | Port (internal) | Networks | Owns |
|---|---|---|---|---|
| web | Next.js (current stable), Tailwind, shadcn/ui, TanStack Query | 3000 (published) | edge | UI, `/api` proxy |
| api | NestJS, Prisma, BullMQ producers | 4000 (published in dev) | edge, core | Auth, REST, SSE, DB writes |
| worker | NestJS standalone, BullMQ consumers, Playwright | none | core, egress | Mail sync, apply runs, ingest/embed jobs |
| ai | FastAPI, sentence-transformers, scikit-learn, PyMuPDF | 8000 | core, egress | Router, parsing, ML, scoring |
| crawler | Scrapy (+scrapy-playwright, fallback only) | 8100 | core, egress | Fetch, extract, normalize → ingest |
| latex | FastAPI-lite + Tectonic | 8200 | core only | Compile `.tex` → PDF in sandbox |
| postgres | pgvector/pgvector:pg16 | 5432 | core | Data |
| redis | redis:7 | 6379 | core | Queues, rate-limit state, caches |
| ollama (optional profile) | Ollama | 11434 | core | Local small model fallback (pull models once with a temporary egress attach, then run offline) |

**Networks:** `edge` (web, api), `core` (`internal: true`: no internet), `egress` (internet access for worker, ai, crawler only). latex, postgres and redis have no egress.

## Repo layout
```
apps/web  apps/api  apps/worker
services/ai  services/crawler  services/latex
infra/docker-compose.yml  infra/.env.example  infra/llm-providers.yaml
docs/  .claude/agents/  CLAUDE.md
```

## LLM router (ai service) {#llm-router}
- **Adapter:** one OpenAI-compatible client per provider, configured in `infra/llm-providers.yaml` (`base_url`, `key_env`, `models`, limits). Gemini via its OpenAI-compatible endpoint.
- **Task chains:** each task has an ordered list, e.g. `field_answers: [groq/fast, gemini/flash, nvidia/*, openrouter/free]`, `tailor_resume: [gemini/flash, groq/large, openrouter/free]`.
- **Selection:** skip providers that are cooling down, over daily quota, or breaker-open; pick the first healthy one.
- **State (Redis):** token bucket per provider+model (RPM/TPM), daily counters, cooldown until `Retry-After`, breaker (open after N consecutive failures, half-open probe after T).
- **Request shape:** `{task, messages|prompt, schema, cache_key?, max_tokens, pii_policy}`; the response is validated with Pydantic, with one repair retry carrying the validation error, then fallthrough to the next provider.
- **Cache:** `sha256(task + normalized_input + schema_version)` in Redis with TTL (JD analyses 7 d, field answers 30 d).
- **PII scrubber:** replace name, phone, email and address with placeholders before sending, then restore. Tasks flagged `local_only` (e.g. mail bodies) use only Ollama or are skipped when it's absent.
- **Observability:** every call is logged (provider, model, task, tokens in/out, latency, outcome, fallback reason) and flushed in batches to `api /internal/llm-calls`.
- **Batching contract:** callers send many items in one call (`items: [{id, ...}]`) and get `{id: result}` back. Chunk by token budget.
- **Health:** `GET /v1/llm/health` returns per-provider state (`ok | cooling | quota | breaker | disabled(no key)`).
- **Endpoint (T-010):** `POST /v1/llm/complete` body `{task, messages|prompt, schema, schema_version="1", cache_key?, max_tokens=1024, pii_policy="scrub|local_only|none"}` returns `{data, provider, model, cached}`; 422 unknown task/schema, 503 problem+json `llm_unavailable` when the chain is exhausted. RPM/TPM use fixed one-minute windows (not a true bucket). Env: `REDIS_URL`, `REDIS_PASSWORD`, `LLM_PROVIDERS_PATH`. PII hook (`PiiHook.scrub/restore`) is a no-op until T-012.

## Key data flows
**Apply (single-page ATS):** user picks a job → `POST /apply/runs` → worker opens the form in Chromium → **scout** extracts the field schema → deterministic mapper fills known fields from profile and answer bank → unknown free-text questions are sent as **one batch** to `ai /v1/apply/answer-batch` → run goes `ready_for_review` → user edits and approves in the UI → worker fills, reads back, handles validation errors, submits → confirmation captured → application becomes `applied`.

**Mail:** user hits Refresh (or the scheduler fires) → `POST /mail/sync` → job `mail-sync` → IMAP fetch of new UIDs → preprocess → rules → ML → low-confidence emails batched to `ai /v1/mail/classify` (LLM adjudication + grounding check) → applications advanced → SSE `mail.sync.completed`. On auth failure: state `needs_attention`, data kept, SSE + notification, UI reconnect screen.

**Jobs:** crawler (scheduled by `api`) pulls due sources → adapters/JSON-LD → normalizes → `POST /internal/jobs/ingest` → `api` dedupes and upserts → `job-embed` job → matching refresh per user → SSE `job.matches.updated`.

**Resume:** upload → validate → `ai /v1/resume/parse` → JSON Resume → edit in UI → render (`latex`) → PDF; tailor produces a variant plus diff (truth guard) → user accepts.

## Deployment
- **Profiles:** `dev` (hot reload, ports open), `demo` (seeded fake data, connectors disabled), `lite` (no ollama, LLM via APIs only).
- **Resource limits (guide):** postgres 512M · redis 128M · api 512M · web 512M · worker 1.5G (`shm_size: 1gb`) · ai 2G · crawler 512M · latex 512M. About 6.5 GB total; ollama adds 3–4 GB.
- **Hardening:** non-root users, `read_only: true` where possible, `cap_drop: [ALL]`, `no-new-privileges`, pinned image digests, healthchecks on all services. See 05-security.
- **Backups:** nightly `pg_dump` to a mounted volume with 7-day rotation (T-082).
- **Public demo (optional):** an always-free VM running profile `demo` behind Caddy with HTTPS and basic rate limiting. Real data never goes to the demo host.

## Failure modes
| Failure | Behaviour |
|---|---|
| All LLM providers down | Rule/ML tiers keep working; LLM-dependent items queue with `pending_llm` and retry with backoff; UI shows a degraded chip |
| Mail auth error | `needs_attention`; no deletion; reconnect UI |
| Crawler source fails | Per-source backoff; stale jobs marked after N missed runs, not deleted |
| ATS form changes | Scout can't map required fields → run `blocked` → user handles manually or edits the mapping |
| CAPTCHA | Run `blocked(human_required)`; user solves via noVNC |
