# Build context is the repo root, so the shared package is available:
#   docker build -f apps/api/Dockerfile .

FROM node:24-alpine AS build
WORKDIR /repo
RUN corepack enable

# Manifests first, so the install layer is cached until dependencies change.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
RUN pnpm install --frozen-lockfile --filter api...

COPY packages/shared packages/shared
COPY apps/api apps/api
RUN pnpm --filter api... build \
  && pnpm --filter api deploy --prod --legacy /out

FROM node:24-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /out .
USER node
EXPOSE 3000
CMD ["node", "dist/server.js"]
