# 01 Product scope

## Goal
One place to find jobs that fit, build ATS-safe resumes, apply with review, and track every application from the inbox. For the owner and a few close people. Also a portfolio piece (demo mode).

## Users
Owner (admin) plus invited users (invite code). No public signup.

## In scope for v1 ("live for my use")
1. **Resume Studio**: upload → structured JSON → LaTeX templates → PDF; ATS parse check; JD match score; per-job tailoring with diff.
2. **Job engine**: crawler over ATS public endpoints, JSON-LD pages and free aggregators; normalization; eligibility flags; semantic matching; import by URL; agentic once-per-site fallback (stretch, T-043).
3. **Tracker + dashboard**: applications, status timeline, funnel, today's queue.
4. **Mail sync**: IMAP (app password), manual Refresh with live status, classification cascade, reconnect flow; job-alert emails feed the job engine (T-049).
5. **Assisted apply**: Playwright for Greenhouse, Lever and Ashby, with scout → batch answers → review → approve → submit.
6. **Answer bank**, notifications, settings, LLM health, data export and delete.

## Later (not v1)
Trained DistilBERT mail classifier · fine-tuned bi-encoder and LightGBM ranker · 4B QLoRA model · Workday adapter · learned crawler wrappers · Gmail OAuth · browser extension · interview prep · salary insights · template cloner.

## Non-goals
Public SaaS, payments, scraping LinkedIn/Indeed/Glassdoor/Naukri, mass blind auto-apply, fabricating resume content.

## Constraints
Free only · runs on one machine (8 GB min, 16 GB comfortable) · Docker Compose · LLM via free tiers only, used sparingly (R2).

## Open assumptions (confirm; they change the plan only slightly)
- Deadline unknown. The plan is in sprints of about one focused week each; scale as needed.
- Primary market: India plus global remote.
- Postgres, not Mongo.

## Decisions (ADRs; append, never rewrite)
| ID | Decision | Why |
|---|---|---|
| D-001 | Postgres + pgvector | Relational data plus vector search in one container |
| D-002 | NestJS is the only public gateway; Next proxies `/api` | Same-origin cookies, single security perimeter |
| D-003 | Only NestJS writes to the DB | One owner for schema and invariants; Python stays stateless |
| D-004 | Own LLM router, not LiteLLM | Task-aware chains, quota logic, learning value; ~300 lines |
| D-005 | Cascade: rules → local ML → LLM (batched) | Free-tier quota, latency, accuracy |
| D-006 | IMAP + app password first; Gmail OAuth later | No verification, no 7-day token expiry |
| D-007 | Resume stored as JSON Resume; LaTeX is a render target | Reliable edits; the LLM never writes raw LaTeX |
| D-008 | Playwright worker in TS inside the Nest monorepo | Reuses BullMQ and Prisma |
| D-009 | Prisma ORM (raw SQL for vectors) | Typed schema and migrations; revisit if vector queries get awkward |
| D-010 | Fine-tuned models deferred | Protects the go-live timeline |
