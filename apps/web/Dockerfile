# Build context is the repo root, so the shared package is available:
#   docker build -f apps/web/Dockerfile .

FROM node:24-alpine AS build
WORKDIR /repo
RUN corepack enable

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile --filter web...

COPY packages/shared packages/shared
COPY apps/web apps/web
RUN pnpm --filter web... build

FROM nginx:1.29-alpine
# Rendered at startup with API_URL filled in (the image runs envsubst on templates).
COPY apps/web/nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /repo/apps/web/dist /usr/share/nginx/html
ENV API_URL=http://api:3000
EXPOSE 80
