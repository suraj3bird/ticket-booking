# Concert Ticket Booking

A small ticket booking app for a single concert with three tiers (VIP, Front Row, GA).
The main goal is to never sell the same ticket twice, even when many users book at the same time.

- `apps/api`: Node.js + TypeScript API (Fastify)
- `apps/web`: React + TypeScript frontend (Vite)
- `packages/shared`: types and constants used by both

## Quick start (Docker only)

```bash
docker compose up --build
```

Open http://localhost:8080. This starts Postgres, runs the migrations and seed, then starts the API and the web app (served by nginx, which forwards `/api` to the API). Nothing else needs to be installed.

To see a hold expire without waiting 5 minutes:

```bash
HOLD_TTL_SECONDS=60 docker compose up --build
```

Stop with `docker compose down`; add `-v` to also delete the database.

## Prerequisites for development

- Node.js 24 (see `.nvmrc`)
- pnpm 11 (`corepack enable` picks the right version from `package.json`)
- Docker, for Postgres

## Running locally for development

```bash
pnpm install
cp .env.example .env
pnpm build                    # builds the shared package the apps depend on

docker compose up -d --wait db
pnpm --filter api migrate     # create tables
pnpm --filter api seed        # one concert: VIP 100 @ $100, Front Row 200 @ $50, GA 5000 @ $10

pnpm --filter api dev         # API on http://localhost:3000
pnpm --filter web dev         # web on http://localhost:5173
```

The web dev server forwards `/api` requests to the API, so open http://localhost:5173.

Postgres is exposed on port **5433**, not 5432, so it doesn't clash with a Postgres already installed on your machine.

To start over with an empty database:

```bash
docker compose down -v
docker compose up -d --wait db
pnpm --filter api migrate && pnpm --filter api seed
```

## Tests

```bash
pnpm test
```

API tests run against a real Postgres started in Docker by Testcontainers, so Docker must be running. No local database setup is needed for them.

Web tests cover the pure helpers (money, hold countdown, sold-out details) and need nothing running. Run one side with `pnpm --filter api test` or `pnpm --filter web test`.

## Commands

| Command | What it does |
| --- | --- |
| `pnpm build` | Build all packages |
| `pnpm test` | Run all tests (needs Docker) |
| `pnpm typecheck` | Type-check all packages, tests and scripts |
| `pnpm lint` | Run ESLint |
| `pnpm format` | Format code with Prettier |
| `pnpm format:check` | Check formatting without changing files |
| `pnpm --filter api migrate` | Apply pending database migrations |
| `pnpm --filter api seed` | Create the default concert (skips if it exists) |
| `pnpm load-test` | Burst of parallel reserve requests against a running stack; prints latency and checks for overselling. Options: `--url`, `--requests`, `--concurrency`, `--tier`, `--qty` |
