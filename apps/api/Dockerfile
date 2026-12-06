# T-005. Build context = repo root: docker build -f apps/api/Dockerfile .
FROM node:24-slim AS build
RUN corepack enable
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json tsconfig.base.json ./
COPY apps/api/package.json apps/api/
RUN pnpm install --frozen-lockfile --ignore-scripts --filter @applyxpert/api...
COPY apps/api apps/api
RUN pnpm -F @applyxpert/api build \
 && pnpm --config.minimumReleaseAge=0 --filter @applyxpert/api --prod deploy --legacy /out

# One-shot schema migration (has the prisma CLI): docker compose runs it before api.
FROM build AS migrate
WORKDIR /repo/apps/api
USER node
ENV HOME=/tmp
CMD ["node_modules/.bin/prisma", "migrate", "deploy"]

FROM node:24-slim
ENV NODE_ENV=production PORT=4000
WORKDIR /app
COPY --from=build /out/node_modules node_modules
COPY --from=build /repo/apps/api/dist dist
RUN mkdir -p /data/uploads && chown node:node /data/uploads
USER node
EXPOSE 4000
CMD ["node", "dist/main.js"]
