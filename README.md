# Juice Center: QR Digital Menu & Simple Ordering

A mobile-first digital menu for a small juice/food shop. Customers scan a QR code, browse the menu and optionally place an order to get a token number. Staff see orders live on a tablet and move them Pending → Accepted → Preparing → Ready → Completed. No customer app, login or OTP.

**Stack:** Next.js 16 · React 19 · TypeScript · Tailwind 4 · PostgreSQL · Prisma · Playwright/Vitest.

```bash
npm install
cp .env.example .env     # fill in the values
createdb qr_menu && npx prisma migrate deploy && npm run db:seed
npm run dev              # http://localhost:3000/menu  and  /admin
```

Full documentation is in [`docs/`](docs/): start with [`docs/README.md`](docs/README.md) (setup, environment variables, admin login) and [`docs/deployment.md`](docs/deployment.md) (Docker / Railway / VPS).
