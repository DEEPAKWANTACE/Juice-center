# QR Digital Menu & Simple Ordering

A mobile-first digital menu for a small juice/food shop. Customers scan a QR code, browse the menu, and (optionally) place an order and get a token number. Staff see orders appear live on a tablet and move them through **Pending → Accepted → Preparing → Ready → Completed**.

There is **no customer app, no customer login, no OTP**. The "token" is just the order number (e.g. `#104`).

## Features

**Customers** (no account needed)
- QR opens `/menu`: categories, products with photos, prices, sold-out status
- Cart (saved on the phone), quantity controls, undo, optional note
- One-tap order → server-generated token, confirmation page that survives refresh and shows live status

**Staff** (login required, tablet-first)
- Live order board with new-order banner, tab-title badge, optional sound and browser notifications
- One big button per order for the next step; cancel from any active state
- Dashboard (today's orders by status, sales), order list, order details, history with date filters
- Category and product management, photo upload, one-tap availability switch
- QR codes (PNG/SVG, several print sizes), optional per-location QR codes
- "Accepting orders" switch and shop name

**Reliability & safety**
- Unique, gapless daily tokens even under simultaneous orders; double-taps and retries never create duplicates
- Old orders keep their original prices (item snapshots)
- Strict input validation, rate limiting, CSRF/XSS protections, validated and re-encoded image uploads

## Technology

Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS 4 · PostgreSQL · Prisma · zod · jose (sessions) · sharp (images) · qrcode · Vitest · Playwright. One app, one database, no microservices.

## Quick start (development)

Requirements: Node 22+ and a PostgreSQL 14+ database.

```bash
npm install
cp .env.example .env          # then edit the values (see below)
createdb qr_menu              # or use: docker compose up -d db
npx prisma migrate deploy     # create the tables
npm run db:seed               # demo menu + demo orders + the admin user from .env
npm run dev                   # http://localhost:3000
```

Open `http://localhost:3000/menu` (customer) and `http://localhost:3000/admin` (staff).

## Environment variables

| Variable | Required | Meaning |
|---|---|---|
| `DATABASE_URL` | yes | PostgreSQL connection string |
| `AUTH_SECRET` | yes | 32+ random characters; signs staff sessions. `openssl rand -base64 48` |
| `PUBLIC_BASE_URL` | yes | Public address of the site, e.g. `https://menu.myshop.com`. **QR codes point here.** |
| `UPLOAD_DIR` | no | Where product photos are stored (default `./uploads`). Must be a persistent volume in production. |
| `TRUSTED_PROXY_HOPS` | no | Reverse proxies in front of the app (default `1`; Railway/Cloudflare/nginx = 1; none = 0). Used for rate limiting. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | for first admin | Used by the seed and by first-start bootstrap. Password: 10+ characters. |
| `TEST_DATABASE_URL` | for tests | A *separate* database whose name ends in `_test` |

Never commit `.env`. Only `.env.example` (placeholders) belongs in git.

## Database setup

```bash
npx prisma migrate deploy     # apply migrations (safe to repeat)
npm run db:seed               # DEMO data: categories, products, sample orders. Dev only.
```

Production databases should **not** be seeded; see *Admin login setup* and `deployment.md`.

## Admin login setup

- Development: `npm run db:seed` creates the admin from `ADMIN_EMAIL` / `ADMIN_PASSWORD`.
- Production: on every start the app creates the first admin from those two variables **only if there are no users yet** (it never touches an existing account and adds no demo data).
- Create another admin, or **reset a forgotten password**:

```bash
ADMIN_EMAIL=owner@myshop.com ADMIN_PASSWORD='a long passphrase here' npm run admin:create -- --reset
```

(Omit `--reset` to only create a new admin.) Staff sessions last 12 hours.

## Everyday commands

| Command | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build / server |
| `npm test` | Unit and integration tests (needs the `_test` database) |
| `npm run test:e2e` | Builds, then runs the browser tests (phone, tablet, desktop, security) on a throwaway `_e2e` database |
| `npm run typecheck` / `npm run lint` | Static checks |
| `npm run db:migrate` | Create a new migration during development |

## Documentation

`architecture.md` · `database-design.md` · `api-design.md` · `user-flows.md` · `ui-ux-plan.md` · `development-plan.md` · `test-plan.md` · `deployment.md` · `assumptions.md` · `requirements.md` · `project-audit.md`
