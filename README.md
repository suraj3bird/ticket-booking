# Concert Ticket Booking

A small ticket booking app for a single concert with three tiers (VIP, Front Row, GA).
The main goal is to never sell the same ticket twice, even when many users book at the same time.

- `apps/api`: Node.js + TypeScript API (Fastify)
- `apps/web`: React + TypeScript frontend (Vite)
- `packages/shared`: types and constants used by both

## Prerequisites

- Node.js 24 (see `.nvmrc`)
- pnpm 11 (`corepack enable` picks the right version from `package.json`)

## Running locally

```bash
pnpm install
pnpm build                  # builds the shared package the apps depend on

pnpm --filter api dev       # API on http://localhost:3000
pnpm --filter web dev       # web on http://localhost:5173
```

The web dev server forwards `/api` requests to the API, so open http://localhost:5173.

API settings come from environment variables. Copy `.env.example` to `.env` to change them.

## Commands

| Command | What it does |
| --- | --- |
| `pnpm build` | Build all packages |
| `pnpm typecheck` | Type-check all packages |
| `pnpm lint` | Run ESLint |
| `pnpm format` | Format code with Prettier |
| `pnpm format:check` | Check formatting without changing files |
