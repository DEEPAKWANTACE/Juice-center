# Project Audit

Date: 2026-11-30. Scope: `~/my-project` (chosen by the owner; no other directory in the home folder is a menu project).

## Existing architecture
A pristine `create-next-app` scaffold. Nothing project-specific exists.

| Item | Finding |
|---|---|
| Framework | Next.js 16.3.6, App Router (`app/`), React 19.2.8 |
| Language | TypeScript 5, `strict: true`, path alias `@/*` → `./*` |
| Styling | Tailwind CSS 4 via `@tailwindcss/postcss`; Geist fonts via `next/font` |
| Backend | None (Next.js Route Handlers are available but none exist) |
| Database | None. No ORM, no schema |
| Authentication | None |
| Package manager | npm (`package-lock.json`), Node v24.18, npm 11 |
| UI/component libs | None (plain Tailwind) |
| Env config | No `.env*` files. `.gitignore` ignores `.env*` |
| Routes | `/` only (default Next.js landing page) |
| Reusable components | None |
| Tests | No test runner, no tests (only ESLint 9 + `eslint-config-next`) |
| Deployment config | None (no Dockerfile, no CI) |
| Git | Repo initialised, **zero commits** |
| Local tooling | `psql` and `docker` are installed on this machine |

## Existing modules
Only `app/layout.tsx`, `app/page.tsx` (boilerplate), `app/globals.css`, `public/*.svg` (boilerplate icons).

## Risks
1. **Next.js 16 differs from older versions.** Bundled docs live in `node_modules/next/dist/docs/`. Read the relevant guide before writing route handlers, caching, middleware/proxy, or `params` code (e.g. `LayoutProps<"/">` typed helpers are already used).
2. **No database yet**: the persistence choice drives hosting. SQLite is easy but poor on ephemeral hosts; Postgres is the safe default.
3. **Real-time on serverless is awkward** (long-lived SSE connections). Hosting must be a long-running Node process (Railway/VPS/Docker), not pure serverless.
4. **Image storage** needs a persistent volume or object storage; ephemeral disks lose uploads on deploy.
5. **Public unauthenticated order endpoint** → spam/abuse risk. Needs rate limiting, validation, and an owner kill-switch.
6. **Zero commits**: no baseline to diff against. Recommend an initial commit of the scaffold before Phase 1.
7. The home directory is itself a git repo (everything untracked); `my-project` has its own nested `.git`. Make sure commits happen inside `my-project`.

## What can be reused
Next.js App Router + TypeScript + Tailwind 4 + ESLint config, `next/image`, `next/font`. That is the entire stack we need on the front end. Route Handlers replace a separate backend.

## What needs to be created
Database + ORM, schema/migrations/seed, admin auth, API route handlers, customer menu/cart/order UI, admin dashboard, real-time channel, QR generation, image upload, tests, Docker/deploy config, docs.

## Recommended approach
Keep the scaffold. **Single Next.js app (monolith)**: Route Handlers for APIs, PostgreSQL + Prisma, `zod` validation, signed-cookie admin session, SSE for live orders, Dockerised deploy to a long-running host. See `architecture.md`. Dependency list is deliberately short (Prisma, zod, jose, qrcode, vitest + playwright for tests).
