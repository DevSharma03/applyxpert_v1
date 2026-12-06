# 09 Testing and deployment

## Test pyramid
| Layer | Tooling | What | Where |
|---|---|---|---|
| Unit | Jest (api, worker), Vitest (web), pytest (ai, crawler) | Pure logic, mappers, rules, state machines, router | next to code |
| Contract | OpenAPI diff in CI; Pydantic schema tests | Clients stay in sync; `/v1` shapes stable | CI |
| Integration | Jest + supertest + Testcontainers (Postgres, Redis); pytest with fakeredis | Modules with a real DB; queues; cross-user denial | `apps/api/test` |
| Fixture-driven | Recorded HTML/JSON for ATS and crawler; synthetic emails; sample resumes/JDs | Adapters, extractors, classifiers, parsers | `services/*/tests/fixtures` |
| LLM | Mock provider + record/replay; never live calls in CI | Router behaviour; schema repair; grounding | `services/ai/tests` |
| E2E | Playwright (web) against compose `test` profile with mocks | Golden paths | `apps/web/e2e` |
| Security | semgrep, gitleaks, trivy, npm audit, pip-audit; custom SSRF/LaTeX/injection suites | 05-security checklist | CI + `security/` |
| Eval | `pytest -m eval` | Parser accuracy, mail macro-F1, match nDCG | `services/ai/eval` |

## Must-have tests (non-negotiable)
Cross-user denial per module · refresh-token reuse · mail secret never logged · SSRF cases · LaTeX malicious samples · upload malicious samples · prompt-injection fixtures (email and JD) · truth guard rejects fabricated entities · apply cannot submit unapproved · kill switch · idempotent Refresh · UIDVALIDITY reset · router fallback and breaker.

## Fixtures policy
Synthetic or anonymized only (never real resumes or mail in git). Keep fixtures small. When an adapter breaks in the wild, add the new fixture first, then fix (ERRORS.md entry).

## CI pipeline (GitHub Actions)
1. Install with caches → 2. lint + typecheck → 3. unit → 4. integration (Testcontainers) → 5. contract/OpenAPI drift → 6. security scans → 7. build images → 8. E2E (on main and release tags) → 9. eval summary as PR comment.
Budget: PR pipeline < 10 min.

## Compose profiles
| Profile | Purpose | Notes |
|---|---|---|
| `dev` | Daily work | Default: core services have no profile, so plain `up -d` is dev. Ports open on 127.0.0.1 |
| `test` | CI/E2E | Mock LLM, fake IMAP server (GreenMail; only this exists so far), fixture web server |
| `demo` | Showcase | Seed data, connectors disabled, banner "Demo data" |
| `lite` | Small machines | No Ollama; smaller worker pool |
| `full` | Everything incl. Ollama | 16 GB recommended |

## Config and secrets
`infra/.env.example` documents every variable (name, purpose, example, required). LLM keys optional individually. Generate `APP_MASTER_KEY`, JWT secrets and service tokens with a provided script (`pnpm gen:secrets`). Never commit `.env`.

## Deploy
- **Local (primary):** `docker compose --profile full up -d`; data in named volumes; backup script nightly.
- **Optional public demo:** an always-free VM, profile `demo`, Caddy for HTTPS, only ports 80/443 open; no real data; basic rate limits.
- **Runbook (T-084):** prerequisites, first run, create admin and invites, add provider keys, connect mail, upgrade, backup/restore, kill switch, common errors (link to ERRORS.md).

## Release checklist
Tests and scans green · migrations reviewed and forward-only · `.env.example` updated · docs and graph updated · tag `v0.S` · backup taken before upgrade · smoke test (login, refresh mail, open job, render PDF).

## Backups and restore
Nightly `pg_dump` + uploads volume tar, 7-day rotation, monthly restore drill (T-082). Redis is disposable (queues rebuild from DB state).

## Observability (lightweight)
pino JSON logs with request IDs · `/healthz` and `/readyz` per service · LLM health panel · queue dashboard (Bull Board, admin only, behind auth) · simple counters exposed on `/metrics` (Prometheus format, internal only) if needed later.
