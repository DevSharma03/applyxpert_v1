# 08 SDLC plan

Backend first, vertical slices, small releases. Tasks and acceptance live in `tasks/TASKS.md`; this file is the shape.

## Phases
| SDLC phase | What happens | Artifacts | Gate |
|---|---|---|---|
| Requirements | Scope, constraints, ADRs | 01-product-scope | Owner confirms assumptions |
| Design | Architecture, contracts, schema, security, UI | 02–07 | Docs reviewed; OpenAPI skeleton agreed |
| Build | Sprints S0–S5 | Code, tests, docs updated per task | Definition of done (CLAUDE.md §8) |
| Test | Unit, contract, integration, E2E, security, eval | 09 | Sprint exit checks |
| Deploy | Compose profiles, demo, runbook | infra/, runbook | T-084 passes on a clean machine |
| Maintain | ERRORS.md loop, retrain, dependency updates | STATUS, ERRORS | Monthly dependency and quota review |

## Sprints
| Sprint | Theme | Tasks | Exit criteria |
|---|---|---|---|
| S0 | Foundation | T-001–009 | `compose up` healthy; auth works; CI green incl. secret scan |
| S1 | Profile, resume, router, LaTeX | T-010–020 | Upload → JSON → PDF → ParseHealth; router tests prove fallback |
| S2 | Job engine | T-030–042 | ≥ 500 sources, jobs ingested, ranked matches with eligibility flags |
| S3 | Tracker and mail | T-050–059 | Refresh syncs, classifies, advances statuses; auth failure keeps data and alerts |
| S4 | Apply engine | T-060–068 | One real Greenhouse/Lever/Ashby application end to end with review |
| S5 | Frontend | T-070–079 | All screens live on the real API; UX audit clean |
| S6 | Harden, deploy | T-080–085 | Security checklist ticked; E2E green; demo and README done |
**Go-live for own use = end of S4 plus S5 screens for Jobs, Resume, Tracker, Inbox, Apply** (a minimal UI can ship earlier per slice).

## Working loop per task (what an agent does)
1. Read context (CLAUDE.md §0). 2. Restate acceptance in one line. 3. Write failing tests. 4. Implement the smallest diff. 5. Run targeted tests, lint, typecheck. 6. Update docs and contracts if touched. 7. Mark progress (CLAUDE.md §5). 8. SEC-tagged tasks go to `security-reviewer`.

## Branching and releases
Trunk-based with short branches `t-xxx-slug`; PR per task; squash merge with `T-xxx` in the message. Tags `v0.S` at each sprint exit. Rollback = redeploy previous tag; DB migrations are forward-only, so ship backwards-compatible changes first.

## Risk register
| Risk | Likelihood | Impact | Mitigation | Owner |
|---|---|---|---|---|
| Free LLM quotas shrink or change | High | Medium | Cascade, batching, cache, config-driven chains, optional Ollama | AI |
| ATS form drift breaks apply | Medium | Medium | Fixture tests, `blocked` state, manual fallback | AUTO |
| Account bans on job sites | Medium | High | No automation on LinkedIn/Indeed/Glassdoor; caps; jitter; review gate | SEC |
| Mail provider blocks IMAP | Medium | Medium | Clear reconnect UX; Gmail OAuth later | BE |
| Scope creep before go-live | High | High | `Later` list; ADR needed to add scope | Owner |
| Weak mail labels at cold start | Medium | Low | Zero-shot + LLM adjudication + user corrections | AI |
| Crawler legality or blocking | Medium | Medium | robots, ATS public endpoints first, rate limits | AUTO |
| Data loss | Low | High | Nightly dumps, restore test (T-082) | OPS |
| Hardware too small | Medium | Medium | `lite` profile, no Ollama, limits per service | OPS |

## Reporting
Each task ends with a ≤ 5-line note: what changed, tests run, next. STATUS.md changelog is the audit trail.
