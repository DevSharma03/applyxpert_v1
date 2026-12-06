# infra

- `docker-compose.yml`: dev stack. `pnpm gen:secrets && docker compose -f infra/docker-compose.yml up -d --wait`. Profile `test` adds greenmail (skeleton).
- `.env.example`: every variable documented (purpose | example | required). `pnpm gen:secrets` writes `infra/.env` (gitignored), never overwrites existing values.
- `stub/`: tiny Node health servers standing in for web, api, worker, ai, crawler, latex until real builds replace them.
- Checks: `pnpm test:infra` (static compose policy + gen-secrets behaviour).
- Web/api publish on 127.0.0.1 only. postgres, redis, latex are never published; `core` is `internal: true`.

## TODO
- Pin image digests (`image: name:tag@sha256:...`) before any production profile; digests change, so resolve them with `docker buildx imagetools inspect` at release time. Currently tag-pinned: node:22-alpine, pgvector/pgvector:pg16, redis:7-alpine, greenmail/standalone:2.1.3 (tag unverified, test profile not yet run).
- Profiles `demo`, `lite`, `full` (ollama) not added yet.

## Migrations
`migrate` is a one-shot service (target `migrate` in `apps/api/Dockerfile`, has the Prisma CLI). `api` waits for `service_completed_successfully`, so `up -d` applies pending migrations before the api starts. The prod api image has no Prisma CLI.
