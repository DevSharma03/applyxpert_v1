# ApplyXpert docs index

| File | What it answers |
|---|---|
| `../CLAUDE.md` | Rules, protocol, token discipline. Loaded every session. |
| `context/CONTEXT.md` | Routing table and module graph. Read first. |
| `context/graph.json` | Machine-readable module status, paths, deps, task IDs |
| `context/STATUS.md` | What's done, frozen modules, changelog |
| `context/ERRORS.md` | Solved errors and known gotchas |
| `01-product-scope.md` | Goals, scope, non-goals, decisions (ADRs) |
| `02-architecture.md` | Services, networks, data flows, LLM router, deployment |
| `03-backend.md` | Gateway, modules, endpoints, queues, SSE, state machines, feature mapping |
| `04-database.md` | Tables, indexes, retention |
| `05-security.md` | Threat model, controls, per-component hardening |
| `06-ui-flow-design.md` | Design system, screens, flows, microcopy |
| `07-ml-nlp.md` | Resume, jobs, mail, apply intelligence; metrics |
| `08-sdlc-plan.md` | SDLC phases, sprints, gates, risks |
| `09-testing-deployment.md` | Test strategy, CI, compose profiles, backups, demo |
| `10-agents-workflow.md` | Agent roles, handoffs, skills/plugins mapping |
| `tasks/TASKS.md` | The task list (IDs, deps, owners, acceptance) |

Reading order for a human: 01 → 02 → 08 → TASKS. Reading order for Claude: CLAUDE.md → CONTEXT.md → the row you need.
