# Architecture

One Next.js 16 app (monolith), one PostgreSQL database, one container. No microservices.

```
Phone ──QR──► /menu (RSC, cached) ──► /api/orders ─┐
Tablet ──► /admin (client) ◄── SSE /api/admin/events ◄─ Postgres ◄─┘
                         └── /api/admin/* (cookie session)
```

## Frontend
- App Router. Public pages are Server Components that read the menu through a small **in-process cache** (`lib/server/menu-cache.ts`, 30 s TTL, invalidated immediately by every admin change), so scans are fast and cheap. It is deliberately *not* Next's persistent data cache, which survives restarts/deploys and could serve stale or wrong-shaped data after a database restore or release.
- Client Components only where needed: cart (React context + `localStorage`), place-order button, admin dashboard/live list, forms.
- Tailwind 4, mobile-first. `next/image` with lazy loading. Skeletons + empty/error states on every data view.
- Routes: `/menu`, `/cart`, `/order/[publicId]`, `/admin/login`, `/admin`, `/admin/orders`, `/admin/orders/[id]`, `/admin/categories`, `/admin/products`, `/admin/history`, `/admin/qr`.

## Backend
- Route Handlers under `app/api/**`, thin: parse (zod) → call a service function → map to a response.
- Business logic in `lib/server/services/*` (orders, menu, auth, qr) so it is unit-testable without HTTP.
- `lib/server/db.ts` Prisma singleton. `lib/server/errors.ts` typed `AppError` → consistent JSON errors.

## Database
PostgreSQL + Prisma migrations. Details in `database-design.md`. Money as integer paise. Order items snapshot name and price.

## Authentication
- Customers: none.
- Admin: email + password (scrypt via `node:crypto`, no extra dep) → signed JWT (`jose`) in HttpOnly/Secure/SameSite=Lax cookie. `requireAdmin()` helper called in every admin route handler and admin page layout (Next 16 proxy/middleware is only a redirect convenience, never the sole guard). CSRF: SameSite cookie + JSON-only content type + Origin header check on mutating requests.

## Order processing
`POST /api/orders` → validate → one DB transaction: (1) check shop accepting orders, (2) load products by id, reject unavailable/deleted, (3) compute prices/total server-side, (4) atomically allocate the next token, (5) insert order + items, (6) commit. Idempotency key makes retries safe. Details of the token algorithm in `database-design.md`.

## Token / concurrency
Token allocated with a single atomic `INSERT … ON CONFLICT DO UPDATE … RETURNING` on `order_counters(business_date)` **inside the order transaction**. Row lock serialises concurrent orders, so no duplicates; a rolled-back transaction releases the number (no gaps from failures). `UNIQUE(business_date, order_number)` and `UNIQUE(idempotency_key)` are the safety nets.

## QR
Server route renders PNG/SVG of `${PUBLIC_BASE_URL}/menu[?q=code]` with `qrcode`. `qr_codes` rows hold label + code for future per-location QRs; MVP has a single "Main menu" row.

## Notification (live orders)
- `GET /api/admin/events` (SSE, admin-auth): server checks the DB every 2s for orders with `updated_at/created_at` > last cursor and pushes `order.created` / `order.updated` events; 25s heartbeat. Works on a single instance and across multiple instances (DB is the source of truth), with no extra infra. Upgrade path: Postgres `LISTEN/NOTIFY`.
- Client: `EventSource` with auto-reconnect; on failure falls back to polling `/api/admin/orders?since=`. Dedupes by order id.
- Visual: new-order banner + highlighted card + tab-title badge; optional sound (`<audio>`) and `Notification` API after explicit opt-in.

## Error handling
Uniform error JSON `{ error: { code, message, fields? } }`. Server logs structured errors with request id; never leaks stack traces/SQL. Client shows inline form errors, toast for network failure, and keeps cart on failure. `error.tsx`/`not-found.tsx` boundaries per segment.

## Security
- Input: zod on every body/query/param; reject unknown fields; length/number caps.
- SQLi: Prisma parameterised queries only; no raw SQL except the fixed counter upsert (parameterised `$queryRaw` tagged template).
- XSS: React escaping; no `dangerouslySetInnerHTML`; user notes rendered as text; CSP + `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options` headers in `next.config.ts`.
- Uploads: auth only, ≤2 MB, magic-byte sniffing (jpeg/png/webp), server-generated filenames, never executed, served with fixed `Content-Type`.
- Secrets: env vars only (`DATABASE_URL`, `AUTH_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `PUBLIC_BASE_URL`, `UPLOAD_DIR`); `.env` git-ignored; `.env.example` committed; startup validation of env via zod.
- Abuse: rate limits (login, order create); honeypot field; order caps; shop kill-switch. Public order page uses random 128-bit `public_id`.
- Auth hardening: constant-time compare, generic login error, lockout/backoff after repeated failures.

## Deployment
Dockerfile (multi-stage, `next build` standalone) + `docker-compose.yml` for local Postgres. Production: Railway (app service + Postgres + volume for uploads) or any VPS with Docker + Caddy/Nginx for TLS. Release step: `prisma migrate deploy`. Health endpoint `GET /api/health`. Daily DB backup via provider snapshots.

## Proposed folder structure
```
app/
  (public)/menu/page.tsx  cart/page.tsx  order/[publicId]/page.tsx
  admin/login/  admin/(dash)/{page,orders,categories,products,history,qr}/
  api/
    menu/ categories/ products/ orders/        (public)
    admin/{login,logout,dashboard,orders,categories,products,qr,events,upload,settings}/
    health/
components/{menu,cart,order,admin,ui}/
lib/
  client/ (cart store, sse hook, fetch helper)
  server/ (db, auth, errors, rate-limit, env, services/, storage/)
  shared/ (zod schemas, types, money, status machine)
prisma/ schema.prisma  migrations/  seed.ts
tests/ unit/ api/ e2e/
docs/
Dockerfile  docker-compose.yml  .env.example
```

## New dependencies (kept minimal)
`prisma` + `@prisma/client`, `zod`, `jose`, `qrcode`; dev: `vitest`, `@playwright/test`, `tsx`. Password hashing uses built-in `node:crypto`. No UI kit, no state library, no websocket library.


---

# Implementation notes (what changed vs. the original plan)

- **Menu cache**: in-memory + explicit invalidation (above). Multi-instance deployments would each cache for up to 30 s; **run a single instance** (the supported setup for a one-shop app).
- **Images**: every upload is decoded and re-encoded to a ≤800 px WebP with `sharp` (strips metadata/payloads, shrinks phone photos). Served from `/api/images/[name]` with immutable caching; the lettered placeholder shows for products with no photo *or* a file that fails to load.
- **Live orders**: SSE with a 15 s look-back window + per-connection de-dupe (late-committing transactions are never lost), polling fallback, stall watchdog, reconnect on tab wake. See `api-design.md`.
- **Token allocation**: atomic counter upsert inside the order transaction; idempotency key regenerated on every cart change on the client; same key + same cart → same order, same key + different cart → 409.
- **Security hardening** (P15): streaming body-size caps, proxy-aware client IP (`TRUSTED_PROXY_HOPS`), per-(IP+email) login throttling with a per-account ceiling, redacted structured error logs with request ids, HSTS in production.
- **Light theme only** and 44 px touch targets everywhere (enforced by an automated e2e audit).
