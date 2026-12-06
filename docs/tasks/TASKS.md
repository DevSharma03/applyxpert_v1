# TASKS

Rules: pick the first `[ ]` whose deps are all `[x]`. Acceptance is the contract. IDs are stable; gaps are intentional.
Owners: **BE** backend-dev · **DB** db-architect · **AI** ai-ml-engineer · **AUTO** automation-engineer · **FE** frontend-dev · **SEC** security-reviewer (sign-off) · **QA** qa-tester · **WF** workflow-logic · **OPS** devops-deploy.
Sizes: S ≤ ½ day · M ≈ 1 day · L ≈ 2–3 days.
Backend-first: each sprint finishes its backend slice, then the matching UI task(s) in Sprint 5 (UI tasks can start early against the merged OpenAPI contract).

## S0 Foundation
| ✓ | ID | Task | Owner | Deps | Size | Acceptance | Notes |
|---|---|---|---|---|---|---|---|
| [x] | T-001 | Monorepo skeleton (pnpm workspaces; folders per 02-architecture) | OPS | none | S | `pnpm i` works; tree matches doc; root scripts exist | 2026-12-06; skeleton + scripts/check-skeleton.mjs |
| [x] | T-002 | `docker-compose` (dev profile), networks edge/core/egress, healthchecks, `.env.example`, `pnpm gen:secrets`, profiles `dev` + `test` skeleton; services not built yet run as health stubs | OPS | T-001 | M | `up -d` → all healthy < 90 s (stubs count); only web (and api) published; core has no internet | 2026-12-06; branch t-002-compose (uncommitted) |
| [x] | T-003 | CI: lint, typecheck, unit, build, gitleaks, semgrep, trivy fs, npm audit, pip-audit | OPS | T-001 | M | Green on empty PR; fails on a planted fake secret | 2026-12-06; CI workflow + checks; workflow run on GitHub, semgrep, trivy, audits not yet run locally |
| [x] | T-004 | Prisma baseline schema (users, tokens, invites, profiles) + migrate pipeline + pgvector ext | DB | T-002 | M | `migrate deploy` clean on a fresh DB; `\dx` shows vector  | 2026-12-06; Prisma 7 + adapter-pg; audit_log + invites.used_at in baseline; DB tests need TEST_DATABASE_URL |
| [x] | T-005 | Nest core: zod env, pino redaction, problem+json filter, health, throttler, helmet, OpenAPI | BE | T-002 | M | Bad env fails boot; error shape test; `/healthz` 200; `/api/docs` generated | 2026-12-06; vitest+swc (Nest 12 ESM); routes /api/v1, /healthz /readyz unprefixed |
| [x] | T-006 | Auth: invite register, login (argon2id), JWT + rotating refresh, reuse detection, logout, CSRF, admin invite endpoints, first-admin seed (`pnpm seed:admin`) | BE + SEC | T-004, T-005 | L | E2E incl. refresh-reuse revokes family; register fails without a valid invite; non-admin can't create invites; throttle test; cross-user test scaffold  | 2026-12-06; security-reviewer SIGN-OFF (+follow-ups fixed); 51 api tests w/ DB; @node-rs/argon2 + jose |
| [x] | T-007 | OpenAPI → TS client generation for web and worker; CI diff check | BE | T-005 | S | `pnpm openapi:gen` output committed; CI fails on drift  | 2026-12-06; in-repo generator + openapi-fetch (openapi-typescript >1 MB, TS peer clash); swap if spec grows |
| [x] | T-008 | FastAPI base: structure, `/healthz`, service-token auth, Pydantic settings, JSON logs | AI | T-002 | S | 401 without token; 200 with | 2026-12-06; X-Service-Token header; httpx2 (pydantic org) dev dep |
| [x] | T-009 | Project scaffolds/skills: `new-nest-module`, `add-ats-adapter`, `add-mail-rule` | OPS | T-005 | M | Each generates a compiling module + failing-then-passing test stub | Saves tokens later | 2026-12-06; skills + scripts/scaffold generators |

## S1 Core backend: profile, resume, LLM router, LaTeX
| ✓ | ID | Task | Owner | Deps | Size | Acceptance | Notes |
|---|---|---|---|---|---|---|---|
| [x] | T-010 | LLM router core: OpenAI-compatible adapter, YAML task chains, Redis buckets/cooldown/breaker/daily quota, cache, schema validate + repair, call logging | AI | T-008 | L | Mock-provider tests: 429→cooldown→fallback; breaker open/half-open; cache hit = 0 calls; repair retry  | 2026-12-06; mock-provider tests only; Redis fixed-window RPM/TPM; call-log flush loop not started yet (T-013) |
| [ ] | T-011 | Provider configs: Groq, Gemini (OpenAI-compat), OpenRouter `:free`, NVIDIA; `/v1/llm/health` | AI | T-010 | M | Missing key → provider `disabled`, no crash; health reflects states | |
| [ ] | T-012 | PII scrubber + rehydrator; `local_only` policy | AI + SEC | T-010 | M | Property test round-trip; outbound payload contains no raw PII in tests | |
| [ ] | T-013 | `api/system`: LLM health proxy, `/internal/llm-calls` sink | BE | T-011, T-005 | S | Admin-only; user token → 403 | |
| [x] | T-014 | Resume upload: size/type/magic-byte checks, quarantine, idempotency | BE + SEC | T-006 | M | Rejects polyglot, encrypted PDF, zip-bomb samples  | 2026-12-06; security-reviewer SIGN-OFF (re-review); new table resume_uploads; no Idempotency-Key header (sha256 unique key instead) |
| [ ] | T-015 | Resume parser → JSON Resume with per-field confidence; LLM only for low-confidence sections (≤ 1 call) | AI | T-010, T-014 | L | ≥ 90% field accuracy on 20 fixture resumes; ≤ 1 LLM call per resume  | MANDATORY (T-014 review): parser must ignore all PDF actions/JS, never follow links or embedded files, run with time and memory caps, cap real DOCX inflate size |
| [ ] | T-016 | Profile and resume CRUD, versioning, import-from-resume | BE | T-015, T-004 | M | CRUD + user-scoping denial tests | |
| [x] | T-017 | LaTeX service (Tectonic, sandboxed) + 3 ATS-safe single-column templates | OPS + SEC | T-002 | L | Compile ≤ 10 s; `\write18`, `\input{/etc/passwd}` samples blocked; no network  | 2026-12-06; security-reviewer SIGN-OFF + fixes; Tectonic 0.17.0 bundle baked in; image 327 MB; `pnpm test:latex` |
| [ ] | T-018 | JSON→LaTeX renderer (Jinja, escaping), `/resumes/:id/render`, templates module | BE | T-016, T-017 | M | Special-char fuzz compiles; PDF parse-check ≥ 90  | NOTE (T-017): templates use Jinja filters map/select; renderer must support them (Python Jinja2 in ai/latex, or Nunjucks in api) or simplify templates |
| [ ] | T-019 | ATS ParseHealth checker | AI | T-015 | M | Rubric tests; 2-column and image-only fixtures flagged | |
| [ ] | T-020 | JD match score + tailor with truth guard + diff (input: `jobId` or pasted `jdText`) | AI + WF | T-010, T-016 | L | Injected fabricated skill is rejected; 1 LLM call per tailor; cached; works with pasted JD (no jobs table needed) | |

## S2 Job engine
| ✓ | ID | Task | Owner | Deps | Size | Acceptance | Notes |
|---|---|---|---|---|---|---|---|
| [ ] | T-030 | Jobs/companies/sources schema + `/internal/jobs/ingest` (dedupe, upsert) | DB + BE | T-004, T-006 | M | Re-ingest is idempotent; dedupe test | |
| [ ] | T-031 | Crawler base: Scrapy, robots, per-domain limits, Redis frontier, SSRF guard | AUTO + SEC | T-002 | L | SSRF test suite (private IPs, redirects, rebinding) passes | |
| [ ] | T-032 | ATS adapters: Greenhouse, Lever, Ashby, Workable, SmartRecruiters | AUTO | T-031 | L | Recorded-fixture tests per adapter; normalized output schema | |
| [ ] | T-033 | JSON-LD `JobPosting`, sitemap and RSS extractors | AUTO | T-031 | M | Fixtures from 5 real pages parse correctly | |
| [ ] | T-034 | Source discovery: seed lists, Common Crawl ATS-pattern query job, ATS fingerprint | AUTO | T-032 | M | ≥ 500 distinct sources created from seed; no duplicates | |
| [ ] | T-035 | Free aggregators: Adzuna (IN), Remotive, RemoteOK, Himalayas, Arbeitnow, HN | AUTO | T-030 | M | Each source ingests; API-key-less ones work offline from fixtures | |
| [ ] | T-036 | Normalizer: work mode, country, salary, seniority, dedupe hash | AI | T-030 | M | Table-driven tests ≥ 95% on fixture set | |
| [ ] | T-037 | Embeddings (bge-small, CPU) + pgvector HNSW index + `job-embed` queue | AI + DB | T-004 | M | 1k jobs embed < 2 min on CPU; ANN query < 100 ms | |
| [ ] | T-038 | Eligibility rule engine with evidence sentences | AI + WF | T-036 | M | Fixture precision ≥ 0.9 on work-auth/location flags | |
| [ ] | T-039 | Matching: hard filters + score formula, `/jobs`, `/matches`, refresh | BE + AI | T-037, T-038 | L | nDCG@10 reported on labelled pairs; API filter tests | |
| [ ] | T-041 | Crawl scheduler, tiers, freshness, closed detection, `/system/crawl-status` | BE + AUTO | T-032 | M | Source with 3 misses → posting closed, not deleted | |
| [ ] | T-042 | Import-by-URL (adapter/JSON-LD), save/ignore feedback events | BE | T-033, T-039 | M | Known ATS URL imports; unknown URL returns clear error | |
| [ ] | T-043 | **Stretch:** agentic fallback for unknown career pages: LLM/browser extracts once, emits a cached per-site wrapper, later runs need no LLM | AUTO + AI | T-033, T-010 | L | Unknown fixture site extracts correctly; second crawl makes 0 LLM calls; SSRF guard applied | Your "agentic crawler" ask; drop first if S2 slips |

## S3 Tracker and mail
| ✓ | ID | Task | Owner | Deps | Size | Acceptance | Notes |
|---|---|---|---|---|---|---|---|
| [ ] | T-050 | Applications module + status machine + events timeline + stats | WF + BE | T-030 | L | Transition table tests; mail never regresses status | |
| [ ] | T-051 | Mail connections: IMAP app password, AES-GCM at rest, test endpoint, state machine | BE + SEC | T-006 | M | Secret never in logs (grep test); bad password → `needs_attention` | |
| [ ] | T-052 | IMAP sync worker: incremental by UID, UIDVALIDITY handling, idempotent by Message-ID | BE | T-051 | L | Double-click Refresh creates no duplicates; UIDVALIDITY reset test; runs against GreenMail in the `test` profile | |
| [ ] | T-053 | Mail preprocess + rules tier (ATS senders, patterns, `.ics`) | AI | T-008 | M | Precision ≥ 0.95 on rule fixtures | |
| [ ] | T-054 | ML tier (zero-shot → TF-IDF+LR) + eval harness | AI | T-053 | M | Macro-F1 reported; baseline committed | |
| [ ] | T-055 | Entity extraction: company, role, dates, links | AI | T-053 | M | Fixture accuracy ≥ 85% | |
| [ ] | T-056 | Confidence gate, batched LLM adjudication, grounding check, disagreement log | AI | T-054, T-010 | L | Prompt-injection fixtures don't change labels; failed grounding → `other` + flag | |
| [ ] | T-057 | Mail → application matcher and status proposals | WF | T-050, T-056 | M | Fuzzy-match tests; user-set terminal state preserved | |
| [ ] | T-058 | Notifications + SSE hub + `needs_attention` flow + `/mail/sync` | BE | T-052, T-006 | M | SSE reconnect with Last-Event-ID; auth failure emits event, data intact | |
| [ ] | T-059 | Correction endpoint → labels; retrain script + promote-if-better | AI | T-056 | M | Retrain improves or is rejected automatically | |
| [ ] | T-049 | Job-alert emails → extract job links → import-by-URL → job feed | AI + BE | T-056, T-042 | M | Fixture alert email yields N jobs in feed; non-ATS links ignored; SSRF guard applied | Feature 4 "new job alerts" |

## S4 Apply engine
| ✓ | ID | Task | Owner | Deps | Size | Acceptance | Notes |
|---|---|---|---|---|---|---|---|
| [ ] | T-060 | Answer bank (embedding match, sensitive flag) | BE + AI | T-016, T-037 | M | Paraphrased question hits bank ≥ 0.88; sensitive never auto-generated | |
| [ ] | T-061 | Worker app: BullMQ consumer, Playwright pool, per-user profile, noVNC (localhost) | AUTO | T-002, T-006 | L | Runs headed in Docker; `shm_size` set; noVNC not public | |
| [ ] | T-062 | Scout: schema extraction for Greenhouse, Lever, Ashby | AUTO | T-061 | L | Schema matches fixtures for 3 live-like forms | |
| [ ] | T-063 | Deterministic field mapper + option matcher | AI | T-060 | M | ≥ 90% of standard fields mapped on fixtures | |
| [ ] | T-064 | Batch answer generation (1 call per run/step), review queue API, `apply/runs` | AI + BE + WF | T-063, T-010 | L | 1 LLM call per run; truth guard; SSE `needs_review` | |
| [ ] | T-065 | Fill, read-back verify, validation retry loop | AUTO | T-062, T-063 | L | Fills fixture forms; mismatch detected and retried ≤ 2 | |
| [ ] | T-066 | Resume upload step, optional cover letter | AUTO | T-065, T-018 | M | Correct variant attached | |
| [ ] | T-067 | Approve gate, submit, confirmation capture → application `applied` | WF + AUTO | T-064, T-065, T-050 | M | Test: cannot submit unapproved; confirmation text stored | |
| [ ] | T-068 | Daily caps, jitter, backoff, kill switch, blocked states (captcha/login) | AUTO + SEC | T-067 | M | Kill switch cancels all runs; caps enforced | |

## S5 Frontend
| ✓ | ID | Task | Owner | Deps | Size | Acceptance | Notes |
|---|---|---|---|---|---|---|---|
| [ ] | T-070 | Design tokens, Tailwind theme, shadcn primitives, core components | FE | T-007 | M | Storybook-less demo page; contrast check script passes | |
| [ ] | T-071 | App shell, auth screens, onboarding wizard, SSE hook | FE | T-070, T-006, T-016 | L | Login, onboarding, route guards work; `ux-audit` pass | |
| [ ] | T-072 | Dashboard | FE | T-071, T-050 | M | Funnel + "Needs you" from live API | |
| [ ] | T-073 | Jobs feed, filters, detail slide-over, eligibility chips | FE | T-071, T-039 | L | 375 and 1280 screenshots; keyboard nav | |
| [ ] | T-074 | Resume Studio: editor, PDF preview, ATS panel, tailor diff, templates | FE | T-071, T-018, T-019, T-020 | L | Edit → render → preview loop < 8 s | |
| [ ] | T-075 | Tracker kanban + timeline | FE | T-071, T-050 | M | Drag to change status; timeline shows evidence | |
| [ ] | T-076 | Inbox: Refresh, live status, reconnect banner and screen, label fixes | FE | T-071, T-058 | M | Simulated auth failure shows banner; data still visible | |
| [ ] | T-077 | Apply queue and run review | FE | T-071, T-064, T-067 | L | Every field shows its source chip; approve flow works | |
| [ ] | T-078 | Settings: answer bank, connections, invites (admin), LLM health, limits, export/delete | FE | T-071, T-060, T-013 | M | Export downloads; delete asks named confirmation | |
| [ ] | T-079 | A11y, viewport and UX audit pass across all screens | FE + QA | T-072…T-078 | M | `ux-audit` clean; axe has no critical issues | |

## S6 Harden, test, deploy
| ✓ | ID | Task | Owner | Deps | Size | Acceptance | Notes |
|---|---|---|---|---|---|---|---|
| [ ] | T-080 | E2E golden paths (Playwright): onboard → match → tailor → apply-review → mail refresh | QA | T-079 | L | Runs in CI with mocks; < 10 min | |
| [ ] | T-081 | Security review pass against 05-security checklist | SEC | T-068, T-079 | M | Checklist all ticked; findings fixed or logged | |
| [ ] | T-082 | Backups, retention sweep, data export/delete jobs | OPS + BE | T-004 | M | Restore test succeeds; sweep removes expired rows only | |
| [ ] | T-083 | Demo mode + seed data | OPS + BE | T-079 | M | `--profile demo` boots with fake data and no connectors | |
| [ ] | T-084 | Deployment runbook (local + optional free VM + Caddy HTTPS) | OPS | T-083 | M | Fresh machine → running in < 30 min following the doc | |
| [ ] | T-085 | README: architecture diagram, metrics table, demo GIF, setup | OPS | T-083 | S | Metrics come from `pytest -m eval` output | |

## Later
| ID | Task |
|---|---|
| L-01 | DistilBERT mail classifier from `mail_label_log` |
| L-02 | Fine-tune bi-encoder; LightGBM ranker from `job_feedback` |
| L-03 | QLoRA 4B model (bullet rewrite, JD→JSON, mail extraction) + Ollama serving |
| L-04 | Workday step-wise adapter |
| L-05 | Learned wrapper induction beyond the T-043 cache |
| L-06 | Gmail OAuth (testing mode) |
| L-07 | Browser extension: save job, assisted autofill |
| L-08 | Interview prep, salary insights, referral finder, skill-gap view |
| L-09 | Template cloner from an uploaded resume |
