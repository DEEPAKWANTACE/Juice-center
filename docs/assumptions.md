# Assumptions (change any of these before approval)

1. **Project location**: `~/my-project`, keeping the existing Next.js 16 / Tailwind 4 / TypeScript scaffold.
2. **Database**: PostgreSQL (Docker locally, managed Postgres in production) with Prisma. Chosen for safe concurrent counters/transactions.
3. **Hosting**: a long-running Node host (Railway or any Docker VPS). Not pure serverless, because of live updates and local image storage.
4. **Token numbering resets daily** at shop-local midnight (`Asia/Kolkata`), starting at `#1`, e.g. `#104`. Uniqueness is `(business_date, order_number)`. Owner can switch to never-reset if preferred. The customer-facing URL uses a separate random `public_id`, so tokens are not guessable identifiers.
5. **No customer data collected.** Order has an optional free-text note (≤140 chars) only. No name, phone, email. This also keeps privacy obligations minimal.
6. **Prices**: integers in paise (₹80 = 8000), INR only, no tax/discount/modifiers. Totals computed server-side from the DB, never trusted from the client.
7. **Single shop, single admin role.** Multiple admin users supported by the `users` table but no roles/permissions UI. First admin is created by the seed/CLI using `ADMIN_EMAIL`/`ADMIN_PASSWORD` env vars, with no public signup.
8. **Real-time** via Server-Sent Events with a polling fallback (every 5s). No WebSocket server.
9. **Images** *(revised in P5)*: JPEG/PNG/WebP accepted by magic bytes (not filename), input ≤8 MB, ≤50 megapixels; every upload is decoded and **re-encoded to WebP, max 800px**, stored as server-generated `<uuid>.webp` on a persistent volume (`UPLOAD_DIR`) and served via `/api/images/[name]` with immutable caching. Re-encoding strips metadata/embedded payloads and lets staff upload full phone photos. SVG/GIF rejected. Adds the `sharp` dependency (already bundled by Next). Storage sits behind `lib/server/storage` so S3/R2 can replace it.
10. **Delete semantics**: deleting a product/category that has history is a **soft delete** (`deleted_at`), so old orders stay intact. Categories with active products can't be deleted.
11. **Status flow** strictly forward (Pending→Accepted→Preparing→Ready→Completed); Cancelled allowed from any non-completed state. Staff can't skip or go back in MVP.
12. **Order abuse control**: IP rate limit (e.g. 5 orders / 10 min), max 30 line items, quantity ≤ 20 each, and an admin "accepting orders" switch.
13. **Admin session**: HttpOnly, Secure, SameSite=Lax signed cookie (JWT via `jose`), 12h expiry; login rate-limited.
14. **Browser notification/sound** are opt-in toggles on the dashboard (browsers require a user gesture).
15. **QR content**: absolute URL `${PUBLIC_BASE_URL}/menu` (optionally `?q=<code>`). QR image generated server-side with the `qrcode` package.
16. **Languages**: English only. Shop name/logo come from the `settings` table.
17. **Tests**: Vitest for logic/API against a test DB; Playwright for the two critical flows.

## Setup notes (added in Phase 1)
18. Local dev DB is the existing Homebrew Postgres 16 (`qr_menu`, `qr_menu_test`); `docker-compose.yml` is an optional alternative.
19. `@types/node` bumped 20 → 24 (Vitest 5 peer requirement; Node 24 is installed). Prisma pinned to 6.x.
20. Port 3000 is often used by other local projects; use `npx next dev -p 3300` if busy. `PUBLIC_BASE_URL` must match.
21. CSP currently allows inline scripts (required by Next without nonces); revisit in Phase 17.
22. The scaffold has not been committed to git; commit when ready (inside `my-project`).
23. Replacing or removing a product photo deletes the old file; soft-deleting a product keeps its file.
24. Admin sends prices as integer paise; the UI converts from typed rupees (`parseRupees`), max ₹10,000.
25. **Order rate limit** (P8): 60 orders / 10 min per IP (in-memory, single instance). Deliberately generous because customers on the shop's own WiFi share one public IP. No honeypot field: the order API is JSON-only and strict-schema, so form-bot traps add nothing.
26. **Idempotency**: the client regenerates its key on *every* cart change, so retries of an unchanged cart are safe while edits are never mistaken for retries. Server: same key + same cart → returns the existing order (HTTP 200); same key + different cart → 409.
27. Customers can see their order status on `/order/{publicId}` (polls every 8 s until Completed/Cancelled). No personal data is shown or stored.
28. `order_items.position` (added in P8) preserves cart order on tickets.
29. **For the Settings API (later phase):** any change to `shop_name` / `accepting_orders` MUST call `revalidateMenu()` or the cached `/menu` and cart page won't notice (the server still enforces `accepting_orders` on every order regardless).
30. Order alerts: banner + highlighted card + `(n) New orders` tab-title badge are always on; **sound** (Web Audio beep, no audio file) and **browser notifications** are opt-in toggles remembered per device. Notifications only pop when the tab is hidden.
31. Board shows active orders oldest-first (FIFO); new orders arrive at the bottom of the Pending column, highlighted. Completed/cancelled orders leave the board and live under *All orders* / *History*.
32. A dashboard tab left open overnight keeps working: it reconnects after sleep, and the session cookie lasts 12 h (staff log in again each day).
33. **Light theme only** (P14): the design uses explicit light surfaces, so the `prefers-color-scheme: dark` override was removed. It made text invisible on dark-mode phones. `color-scheme: light` is declared.
34. **Touch targets** (P14): every button/select/text input is ≥ 44 px via a base CSS rule; link-style controls and checkbox labels are sized explicitly. Verified by an automated audit at 360/390/768/1024/1440 px on all pages (no overflow, no undersized targets).
35. **Client IP / rate limits** (P15): `TRUSTED_PROXY_HOPS` (default **1**) says how many reverse proxies sit in front of the app; only the X-Forwarded-For entry appended by *our* proxy is trusted, so clients cannot rotate a spoofed header to dodge limits. Railway/Cloudflare/nginx = 1. Direct exposure with no proxy = 0 (everyone shares one bucket; not recommended).
36. **Login throttling** (P15): 5 failures per (IP + email) per 15 min, 40 per email across all IPs, 30 attempts per IP. A stranger cannot lock the owner out from the owner's own connection.
37. **Request bodies** are read with a streaming size cap (64 KB default, 16 KB orders, 4 KB login, 8 MB uploads), so chunked uploads can't exhaust memory.
38. **Errors**: unexpected failures return a generic message plus a short reference id (`X-Request-Id`); the server log line (single-line JSON) has the detail with connection strings and secrets redacted. Unknown `/api/*` paths return a JSON 404.
39. HSTS is sent in production only. `next/font/google` downloads Geist at **build** time, so the Docker build needs internet access.
40. **No `loading.tsx` on `/menu`** (P16): a Suspense boundary makes Next stream the page, briefly leaving a hidden duplicate of every section (same ids) in the DOM; category-chip taps in that window hit the hidden copy and did nothing. The menu is served from a warm in-memory cache, so the skeleton was not worth it. Admin pages keep their loading skeleton (no anchor navigation there).
