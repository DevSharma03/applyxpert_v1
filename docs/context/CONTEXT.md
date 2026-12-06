# Context router (read this instead of exploring)

Find your task, read only what the row lists. `graph.json` has module status, paths, deps and task IDs.

| If the task touches | Read (sections only) | Agent |
|---|---|---|
| Any API endpoint, module, queue, SSE event | 03-backend §Modules, §Endpoints, §Queues | backend-dev |
| State transitions (application, apply run, mail connection) | 03-backend §State machines | workflow-logic |
| Tables, indexes, migrations, pgvector | 04-database | db-architect |
| LLM router, PII scrub, caching | 02-architecture §LLM router; 07-ml-nlp §Router | ai-ml-engineer |
| Resume parse, ATS check, tailor | 07-ml-nlp §Resume; 05-security §Uploads | ai-ml-engineer |
| LaTeX render and templates | 02-architecture §Services; 05-security §LaTeX | backend-dev + devops-deploy |
| Job crawling, ATS adapters, normalization, matching | 07-ml-nlp §Jobs; 05-security §Crawler | automation-engineer + ai-ml-engineer |
| Mail sync, classification | 07-ml-nlp §Mail; 03-backend §Mail | ai-ml-engineer + backend-dev |
| Auto-apply worker | 07-ml-nlp §Apply; 05-security §Apply | automation-engineer |
| Any screen or component | 06-ui-flow-design (tokens, that screen's section) | frontend-dev |
| Auth, secrets, encryption, hardening | 05-security | security-reviewer |
| Compose, CI, deploy, backups | 02-architecture §Deployment; 09-testing-deployment | devops-deploy |
| Tests | 09-testing-deployment | qa-tester |
| What to do next | tasks/TASKS.md (first unchecked task whose deps are `[x]`) | any |

## Module graph

```mermaid
flowchart LR
  web["web"] --> gw["api.core (gateway)"]
  gw --> auth["api.auth"]
  gw --> profile["api.profile"]
  gw --> resumes["api.resumes"]
  gw --> jobs["api.jobs"]
  gw --> apps["api.applications"]
  gw --> mail["api.mail"]
  gw --> apply["api.apply"]
  gw --> notif["api.notifications (SSE)"]
  resumes --> latex["latex"]
  resumes --> airesume["ai.resume"]
  jobs --> aijobs["ai.jobs"]
  mail --> wmail["worker.mail"]
  wmail --> aimail["ai.mail"]
  apply --> wapply["worker.apply"]
  wapply --> aiapply["ai.apply"]
  airesume --> router["ai.router"]
  aimail --> router
  aiapply --> router
  aijobs --> router
  crawler["crawler"] -->|internal ingest| jobs
  gw --> db[("Postgres")]
  gw --> redis[("Redis")]
```

## Rules of thumb
- One task, one agent, one module. Cross-module changes need a contract change first (OpenAPI or `/v1` schema), then each side.
- If graph.json says `frozen`, don't edit except to fix a bug (CLAUDE.md §5).
