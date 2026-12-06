# 10 Agents and workflow

Definitions live in `.claude/agents/*.md`. Use them for isolated work so the main session stays small. Hand each agent a precise brief: task ID, files to touch, acceptance, what not to touch.

## Roles
| Agent | Owns | Writes | Must not |
|---|---|---|---|
| `backend-dev` | Nest modules, DTOs, queues, SSE, OpenAPI | `apps/api`, `apps/worker` (non-apply) | Touch DB schema directly (go through db-architect) |
| `db-architect` | Prisma schema, migrations, indexes, retention | `apps/api/prisma`, `docs/04-database.md` | Edit applied migrations |
| `ai-ml-engineer` | FastAPI service, router, parsers, ML tiers, eval | `services/ai` | Call providers outside the router; write to Postgres |
| `automation-engineer` | Crawler, ATS adapters, Playwright worker | `services/crawler`, `apps/worker/src/apply` | Automate LinkedIn/Indeed/Glassdoor; submit without approval |
| `frontend-dev` | Next.js UI, design system, a11y | `apps/web` | Hand-write API fetchers; skip `ux-audit` |
| `workflow-logic` | Business rules, state machines, status/transition tables | module services + tests | Bypass state-machine guards |
| `security-reviewer` | Review against 05-security; read-only plus findings | findings in PR/task notes; small fixes on request | Approve own code |
| `qa-tester` | Test plans, fixtures, E2E, eval harness | test dirs, fixtures | Change production code except testability hooks |
| `devops-deploy` | Compose, CI, images, backups, runbook | `infra/`, `.github/`, `services/latex` | Publish ports beyond doc |

## Handoff per feature slice
```mermaid
flowchart LR
  P["Task row + acceptance"] --> D["db-architect: schema/migration"]
  D --> B["backend-dev / ai-ml-engineer / automation-engineer"]
  B --> W["workflow-logic: rules and state tests"]
  W --> Q["qa-tester: fixtures + integration"]
  Q --> S["security-reviewer (SEC tasks)"]
  S --> F["frontend-dev: UI slice"]
  F --> O["devops-deploy: image/compose/CI changes"]
  O --> M["Mark progress (CLAUDE.md §5)"]
```
Skip stages that don't apply. The contract (OpenAPI or `/v1` schema) is agreed *before* parallel work starts.

## Parallelization rules
Parallel is fine when modules differ and the contract is merged (e.g. `ai.mail` rules with `api.mail` connection code). Never run two agents on the same files. The main session merges, runs the full affected test set, and updates the graph.

## Skills, plugins, MCP (use if installed; otherwise follow the doc by hand)
| Need | Use |
|---|---|
| Repeated shapes (Nest module, ATS adapter, mail rule) | Project scaffolds from T-009 (made with the skill-creator) |
| UI | `frontend-design` for direction; vectorlab-ux-skills in the order: `page-patterns` → `forms`/`labels` → `empty-states`/`errors`/`loaders` → `typography`/`colour-palette`/`spacing` → `keyboard`/`viewports`/`motion` → `ux-audit`; `anti-slop` on every review; `dataviz` for charts; `superdesign` only to explore alternatives |
| Library API accuracy | A docs-lookup MCP (e.g. Context7) for NestJS, Prisma, BullMQ, Scrapy, Playwright, FastAPI |
| Live UI and ATS inspection | Playwright MCP |
| DB inspection | Read-only Postgres MCP |
| Review | Code-review and security plugins if available, plus semgrep/gitleaks/trivy |
| Wording quality (cover letters, microcopy) | `humanizer` pass on generated text before it ships in UI copy |

## Token budget habits
Read the router row, not the repo · ranged reads · agents return conclusions, not dumps · no restating files · run only affected tests · reuse scaffolds · keep CLAUDE.md under ~150 lines (details live in docs) · graph.json is the map, so update it and nobody re-explores.

## When something breaks
1. grep ERRORS.md. 2. Reproduce with a failing test. 3. Fix the smallest thing. 4. Add the ERRORS.md entry. 5. Never "rebuild" a frozen module.
