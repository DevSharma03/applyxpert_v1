# Prisma (T-004)

Prisma 7: `prisma.config.ts` holds the datasource URL (`DATABASE_URL`), the client is generated to `src/db/generated` (gitignored) and uses the `@prisma/adapter-pg` driver adapter.

- `pnpm db:generate` / `db:migrate:deploy` / `db:migrate:dev` / `db:status` (all need `DATABASE_URL`, except generate).
- Postgres is not published to the host. Use a throwaway DB: `docker run -d -p 127.0.0.1:55432:5432 -e POSTGRES_PASSWORD=t pgvector/pgvector:pg16`, then `DATABASE_URL=postgresql://postgres:t@127.0.0.1:55432/postgres`.
- DB tests (`test/db.spec.ts`) run only when `TEST_DATABASE_URL` (superuser URL) is set; each run creates and drops its own database.
- Never edit an applied migration. Vector columns use `Unsupported("vector(384)")`, HNSW indexes go in raw-SQL migrations (ERRORS G-03). The baseline migration enables `vector`; UUIDs use built-in `gen_random_uuid()` (no pgcrypto).
