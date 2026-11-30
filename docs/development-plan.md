# Development Plan

## Status (all build phases complete; deployment awaiting the owner)

| Phase | Status | Notes |
|---|---|---|
| P1 Project setup | Done | Next 16 baseline, env validation, health check, security headers |
| P2 Database | Done | 8 tables + constraints, seed, constraint tests |
| P3 Admin authentication | Done | signed-cookie sessions, CSRF origin check, throttling |
| P4 Categories / P5 Products | Done | CRUD, soft delete, photo upload (re-encoded to WebP) |
| P6 Customer menu / P7 Cart | Done | cached menu, sticky chips, cart with undo + reconcile |
| P8 Order creation / P9 Token | Done (built together) | token allocation lives inside the order transaction, so they were one unit |
| P10 Dashboard / P11 Status | Done | board, details, history; conditional status updates |
| P12 Real-time | Done | SSE + polling fallback + alerts |
| P13 QR | Done | PNG/SVG, location QR codes; plus Settings (accepting-orders switch) |
| P14 Responsive UI | Done | 5-viewport audit, 44 px targets, light-only theme |
| P15 Validation / errors | Done | body caps, spoof-proof IP, redacted logs, 404/error pages, offline banner |
| P16 Testing | Done | ~400 unit/integration tests + ~70 Playwright tests |
| P17 Production optimisation | Done | mobile (slow 4G, 4× CPU): `/menu` first/largest paint 0.7 s, layout shift 0, blocking time 0; all 9 hot queries use indexes; in-process menu cache; single shared DB pool |
| P18 Deployment | Prepared, **not deployed** | Dockerfile, bootstrap/admin CLI, `deployment.md`. The Docker image was built and run locally against a fresh Postgres container (health check, migrations, bootstrap, uploads, QR, ordering, restart persistence). Deploying needs the owner's hosting account. |

### Notable findings during implementation (all fixed, all covered by tests)
- Dark-mode phones rendered light-on-light text; the app is now light-only.
- Module-level state is **not shared** between Next.js route handlers and pages in a production build: it silently duplicated the menu cache (stale menus after admin changes) and the database pool (multiple pools). Shared state now lives on `globalThis` (`lib/server/singleton.ts`), with regression tests.
- Next's persistent data cache survives restarts/restores, so the menu uses a small in-process cache instead.
- `/menu` streamed through a Suspense boundary, leaving a hidden duplicate of every section for the first moments after load, so category-chip taps did nothing ~50% of the time. `loading.tsx` removed from `/menu`.
- Removing the last cart item hid the Undo bar; `slugify` mangled accents; a DTO leaked internal fields; item order on tickets was random. All found by tests and fixed.

---

Each phase ends with: checks run (`tsc`, `eslint`, tests), docs updated, short report. Significant phases (marked ◆) wait for approval. Dependencies listed are *phase* dependencies; new packages only where stated.

## P1 Project setup ◆
- Objective: runnable baseline. Files: `package.json`, `.env.example`, `lib/server/env.ts`, `docker-compose.yml`, `vitest.config.ts`, `app/layout.tsx` (metadata), remove boilerplate home.
- Tasks: initial git commit of scaffold; add `prisma`, `@prisma/client`, `zod`, `jose`, `qrcode`, `vitest`, `tsx`; zod-validated env; Postgres via docker compose; `/` redirects to `/menu`; `/api/health`; security headers.
- Depends: none. Accept: `npm run dev`, `lint`, `tsc`, `test` pass; health returns db ok. Tests: env validation unit test.

## P2 Database ◆
- Files: `prisma/schema.prisma`, migrations, `prisma/seed.ts`, `lib/server/db.ts`.
- Tasks: all tables, enums, CHECKs, partial unique indexes (raw SQL in migration), seed (5 categories, ~20 products, settings, `main` QR, demo orders in every status, admin from env).
- Depends: P1. Accept: `migrate`+`seed` on a clean DB; constraints reject bad data. Tests: constraint tests (duplicate token, negative price).

## P3 Admin authentication ◆
- Files: `lib/server/auth/*`, `app/api/admin/login|logout`, `app/admin/login`, `app/admin/(dash)/layout.tsx`, `lib/server/rate-limit.ts`.
- Tasks: scrypt hashing, JWT cookie, `requireAdmin`, Origin check, login throttling, logout.
- Depends: P2. Accept: protected pages redirect; APIs return 401 without cookie. Tests: login ok/invalid, expired/tampered cookie, throttling.

## P4 Category management
- Files: `lib/server/services/categories.ts`, `app/api/admin/categories/**`, `app/admin/(dash)/categories`, `lib/shared/schemas`.
- Tasks: CRUD, reorder, soft delete rule, menu cache revalidation. Accept: all CRUD works from UI; non-empty delete blocked. Tests: service + API.

## P5 Product management
- Files: services/products, storage interface (`lib/server/storage`), upload + image-serving routes, admin products UI.
- Tasks: CRUD, availability toggle, upload validation (size, magic bytes), serve images safely. Accept: add product with image; toggle instantly reflected. Tests: upload rejects fake extensions/oversize; price validation.

## P6 Customer digital menu ◆
- Files: `app/(public)/menu`, `components/menu/*`, `GET /api/menu`.
- Tasks: header, sticky category chips, product list, sold-out state, skeleton/error/empty, cached RSC. Accept: works at 360px, loads fast, no JS needed to read the menu. Tests: render tests; e2e smoke.

## P7 Cart
- Files: `lib/client/cart`, `components/cart/*`, `/cart`.
- Tasks: context + localStorage (versioned), add/+/-/remove, totals, floating bar, reconcile against fresh menu (removed/unavailable items). Accept: survives refresh; empty state. Tests: reducer unit tests.

## P8 Order creation ◆
- Files: `lib/server/services/orders.ts`, `POST /api/orders`, place-order UI.
- Tasks: zod validation, server-side pricing, availability + paused checks, transaction, idempotency key, rate limit, snapshot items. Accept: order stored with correct totals; repeat submit returns same order. Tests: pricing, unavailable item, paused, idempotency.

## P9 Token generation ◆
- Files: counter upsert in order service, `GET /api/orders/{publicId}`, `/order/[publicId]`.
- Tasks: atomic counter, daily reset by IST date, confirmation page (refresh-safe), clear cart on success. Accept: 50 parallel orders → 50 unique consecutive tokens; rollback leaves no gap. Tests: concurrency test with `Promise.all`, failure injection.

## P10 Admin order dashboard
- Files: `app/admin/(dash)/page.tsx`, `/orders`, `components/admin/*`, dashboard + orders APIs.
- Tasks: stat tiles, order cards board, details page, filters. Accept: pending order visible within seconds; totals correct. Tests: dashboard counts API.

## P11 Order status management
- Files: `lib/shared/status.ts` (state machine), `PATCH …/status`.
- Tasks: forward-only transitions, cancel, optimistic UI with rollback, conditional update `WHERE status=expected`, timestamps. Accept: full Pending→Completed works from tablet. Tests: all valid/invalid transitions, double-click race.

## P12 Real-time updates ◆
- Files: `app/api/admin/events/route.ts`, `lib/client/useLiveOrders.ts`.
- Tasks: SSE with cursor + heartbeat, reconnect, polling fallback, new-order banner, tab badge, opt-in sound + browser notification. Accept: order placed on phone appears on tablet < 3s; survives connection drop. Tests: event stream integration; manual two-device check.

## P13 QR generation
- Files: `app/api/admin/qr/**`, `app/admin/(dash)/qr`, services/qr.
- Tasks: PNG/SVG generation of `PUBLIC_BASE_URL/menu`, download, preview. Accept: scanned QR opens `/menu`. Tests: output is valid image, URL encoded correctly.

## P14 Responsive UI
- Tasks: audit all screens at 360/768/1024/1440; touch targets, tablet board layout, a11y pass. Accept: no horizontal scroll, all flows usable on phone and tablet. Tests: Playwright viewport runs.

## P15 Validation & error handling
- Tasks: unified error mapper, `error.tsx`/`not-found.tsx`, loading/empty states audit, offline handling, rate-limit tuning, log redaction. Accept: no unhandled 500 with stack trace; every form shows field errors. Tests: invalid-payload matrix.

## P16 Testing
- Tasks: implement `test-plan.md`: unit, API, concurrency, Playwright e2e for the two Definition-of-Done journeys, security checks. Accept: CI-runnable green suite; coverage on services ≥ 80%.

## P17 Production optimisation
- Tasks: image sizing/`next/image`, cache headers, bundle check, DB index review (`EXPLAIN`), standalone build, log format. Accept: Lighthouse mobile perf ≥ 90 on `/menu`.

## P18 Deployment ◆
- Files: `Dockerfile`, `docs/deployment.md`, `docs/README.md`, CI config.
- Tasks: container build, migrate-on-release, volume for uploads, env docs, backup note, smoke test on staging, print-ready QR. Accept: live URL; Definition of Done passes end-to-end on a real phone and tablet.

## Dependency order
P1→P2→P3→(P4→P5)→P6→P7→P8→P9→P10→P11→P12→P13→P14→P15→P16→P17→P18. P13 can run anytime after P6.
