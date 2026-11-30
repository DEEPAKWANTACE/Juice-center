# Test Plan

Tools: Vitest (unit/service/API against a dedicated `*_test` Postgres DB), Playwright (e2e, viewport projects: phone 390×844, tablet 820×1180, desktop 1440×900). Each case lists expected result.

## Customer
| ID | Case | Expected |
|---|---|---|
| C-01 | Open `/menu` from QR URL | Menu renders, no login prompt |
| C-02 | Tap category chip | Scrolls to section, chip active |
| C-03 | Products load | Names, images, prices from DB |
| C-04 | Image fails/missing | Placeholder shown, layout stable |
| C-05 | Price display | ₹ with correct value from paise |
| C-06 | Sold-out product | Disabled, labelled, cannot be added |
| C-07 | Add to cart / stepper +/− | Count & total update |
| C-08 | Remove item (qty→0) | Line removed; undo available |
| C-09 | Empty cart | Empty state, Place Order hidden |
| C-10 | Refresh with items | Cart restored |
| C-11 | Place order | 201, token shown, cart cleared |
| C-12 | Confirmation refresh | Same token via `publicId` |
| C-13 | Price changed after add | Order uses server price; cart refreshed |
| C-14 | Ordering paused | Place Order disabled with message |

## Admin
| ID | Case | Expected |
|---|---|---|
| A-01 | Valid login | Cookie set, dashboard |
| A-02 | Invalid login | Generic error, no cookie |
| A-03 | Dashboard counts/sales | Match DB for today; cancelled excluded from sales |
| A-04 | New order arrives | Appears live ≤3s, banner |
| A-05 | Order details | Items, snapshot prices, timestamps |
| A-06 | Status chain | Pending→Accepted→Preparing→Ready→Completed |
| A-07 | Invalid transition (skip/back) | 409 |
| A-08 | Product create/edit/delete | Reflected on `/menu`; delete is soft; old orders intact |
| A-09 | Availability toggle | Instantly sold-out on menu |
| A-10 | Category CRUD; delete non-empty | 409 for non-empty |
| A-11 | QR generate/download | Valid PNG/SVG; decodes to `/menu` URL |
| A-12 | History filter/pagination | Correct rows & totals |
| A-13 | Price edit | Old orders keep original unit price |

## Concurrency & reliability
| ID | Case | Expected |
|---|---|---|
| R-01 | 50 parallel `POST /api/orders` | 50 distinct, gapless tokens |
| R-02 | Same idempotency key ×5 parallel | Exactly 1 order; all get same token |
| R-03 | Double-click Place Order | One order |
| R-04 | Request fails mid-flight, client retries | One order; if first failed, retry creates it |
| R-05 | DB error during transaction (injected) | Clean error, no partial order, no skipped token |
| R-06 | Day rollover (mock clock) | Token restarts at 1; no unique violation |
| R-07 | Two staff update same order | One wins; other gets 409 |
| R-08 | SSE drop | Auto-reconnect/poll fallback, no missed order |

## Responsive
Run all customer + admin e2e journeys on phone/tablet/desktop; assert no horizontal scroll, tap targets ≥44px, sticky bars don't cover content, board layout on tablet landscape.

## Security
| ID | Case | Expected |
|---|---|---|
| S-01 | Each `/api/admin/*` w/o cookie | 401 (table-driven over all routes) |
| S-02 | Tampered/expired/`alg:none` JWT | 401 |
| S-03 | Admin page URLs unauthenticated | Redirect to login |
| S-04 | Invalid bodies (types, huge, extra keys, negative qty) | 400 with fields |
| S-05 | SQLi strings in note/search/ids | Stored/handled as data; no error |
| S-06 | XSS payload in note/product name | Rendered as text |
| S-07 | Upload: `.php` renamed `.jpg`, >2MB, SVG | 415/413 |
| S-08 | Client sends tampered price/total | Ignored |
| S-09 | Login brute force | 429 / backoff |
| S-10 | Cross-origin mutating request | 403 `BAD_ORIGIN` |
| S-11 | Order spam from one IP | 429 |
| S-12 | Secrets scan | No secrets in repo/bundle; `.env` ignored |

## Definition-of-Done e2e (must pass before release)
1. Phone: `/menu` → add items → cart → place → token displayed.
2. Tablet (separate context): login → order appears → Accept → Preparing → Ready → Completed; customer status page reflects it.

---

# Implementation status (Phase 16)

**Run everything:** `npm test` (unit/integration, 380+ tests, needs Postgres `qr_menu_test`) and `npm run test:e2e` (builds, then runs ~70 Playwright tests against a production server and a *dedicated* `qr_menu_e2e` database that is created, migrated and seeded automatically; it never touches dev data). CI: run `npx playwright install chromium` first; locally the config reuses any cached Chromium.

## Where each planned case lives

| ID | Case | Covered by |
|---|---|---|
| C-01/02/03/05 | QR opens menu, categories, products, price | `e2e/menu-only`, `e2e/definition-of-done`, `unit/menu`, `unit/qr` (decodes to the real URL) |
| C-04 | Image missing / fails | `ProductImage` placeholder (no photo and broken file) |
| C-06 | Sold-out not addable | `e2e/menu-only`, `e2e/admin-menu` |
| C-07..C-10 | Add, stepper, remove (+undo), empty cart, reload | `unit/cart`, `e2e/menu-only` |
| C-11/12 | Place order, token, refresh | `e2e/definition-of-done`, `e2e/ordering-edge`, `unit/orders` |
| C-13 | Price changed after add | `unit/cart` (reconcile), `unit/orders` (server price wins) |
| C-14 | Ordering paused | `e2e/ordering-edge`, `unit/settings` |
| A-01/02 | Login, invalid login | `unit/auth`, `e2e/security` |
| A-03..A-06 | Dashboard, live order, details, status chain | `unit/admin-orders`, `unit/order-status`, `e2e/definition-of-done` |
| A-07 | Invalid transitions (full 6×6 matrix) | `unit/order-status` |
| A-08..A-10 | Product & category CRUD, availability, uploads | `unit/products`, `unit/categories`, `e2e/admin-menu` |
| A-11 | QR generation | `unit/qr` (PNG + SVG decoded back to the URL), `e2e` (page) |
| A-12/13 | History, price-change snapshot | `unit/admin-orders`, `unit/orders`, `unit/schema-constraints` |
| R-01 | 50 parallel orders, unique gapless tokens | `unit/orders` |
| R-02/03 | Same idempotency key ×10 / double-click | `unit/orders`, `e2e/ordering-edge` |
| R-04 | Network failure + retry | `e2e` (offline: cart kept, retry works), `unit/orders` |
| R-05 | DB failure mid-transaction | `unit/orders` (no gap), `unit/hardening` (clean 500) |
| R-06 | Day rollover | `unit/orders` (mocked clock, Asia/Kolkata) |
| R-07 | Two staff same order | `unit/order-status`, `e2e` (conflict banner) |
| R-08 | Live stream drop | `unit/events` (13 cases), `unit/live`; manual: stream blocked → polling → recovers |
| Responsive | Phone / tablet / desktop | `e2e/responsive`: 5 viewports × all pages: no overflow, every control ≥ 44 px, cart bar never hides content, dark-mode phones readable |
| S-01..S-03 | Unauthenticated access | `e2e/security` (every admin page and all 21 admin endpoints) |
| S-02 | Forged / expired / `alg:none` JWT | `unit/auth`, `e2e/security` |
| S-04/05 | Invalid requests, SQLi strings | `unit/*`, `e2e/security`, `unit/hardening` |
| S-06 | XSS in names, notes, shop name | `e2e/security` (rendered as text, never executed) |
| S-07 | Upload attacks (fake ext, SVG, bomb, oversize) | `unit/products` |
| S-08 | Client-supplied prices | `unit/orders` (rejected outright) |
| S-09 | Login brute force / lockout abuse | `unit/auth` |
| S-10 | Cross-origin mutation (CSRF) | `unit/auth`, `e2e/security` |
| S-11 | Order spam, spoofed `X-Forwarded-For` | `unit/orders`, `unit/hardening`; verified live against a production server |
| S-12 | Secrets scan | see *Release checklist* below |

## Release checklist (manual, before going live)
1. `npm test` and `npm run test:e2e` green.
2. `PUBLIC_BASE_URL` is the real https address, **then** print QR codes (the QR page warns on localhost/http).
3. `AUTH_SECRET` is a fresh 48-byte secret; admin password changed from the seed value.
4. `TRUSTED_PROXY_HOPS` matches the hosting (1 for Railway/Cloudflare/nginx).
5. Uploads directory is a persistent volume; database backups enabled.
6. Real-phone check: scan a printed QR on iPhone and Android, place an order, see it on the shop tablet.
7. Secrets scan: `git ls-files | xargs grep -nE "(AUTH_SECRET|ADMIN_PASSWORD|postgres(ql)?://)[^ ]*[A-Za-z0-9]{8,}"` finds nothing but `.env.example` placeholders.
