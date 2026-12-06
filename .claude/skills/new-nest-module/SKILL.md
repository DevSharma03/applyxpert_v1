---
name: new-nest-module
description: Scaffold a NestJS module (controller/service/repo/dto/spec) in apps/api/src/modules with a user_id-scoped repo and a failing cross-user denial test. Use when adding any new API module instead of writing the boilerplate by hand.
---

# new-nest-module

Use for every new Nest module (R9: user-scoped, denial test). Do not use to edit an existing module.

1. `node scripts/scaffold/new-nest-module.mjs <kebab-name> [--dry-run]` (refuses to overwrite).
2. Generated: `apps/api/src/modules/<name>/{<name>.module,controller,service,repo}.ts`, `dto/create-<name>.dto.ts`, `<name>.spec.ts`.
3. Replace the in-memory repo with Prisma; keep the `userId` filter on every query.
4. Replace the `x-user-id` header with the real auth decorator.
5. Make the denial spec pass: set `PENDING = false` (marked `// TODO scaffold: make pass`) only once it runs against the real repo.
6. Import the module in `app.module.ts`, then `pnpm -F api test`, `pnpm lint && pnpm typecheck`, `pnpm openapi:gen`.
7. Update `docs/03-backend.md` if the API changed; then the CLAUDE.md §5 bookkeeping.
