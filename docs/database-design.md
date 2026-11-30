# Database Design (PostgreSQL, Prisma)

All ids `uuid` (or cuid) except where noted. Money = integer paise. Timestamps `timestamptz`, stored UTC; "business date" computed in `Asia/Kolkata`.

## Entities

### users
`id`, `email` (unique, lowercased), `password_hash`, `name`, `is_active` (default true), `created_at`, `last_login_at`.

### categories
`id`, `name` (unique among non-deleted), `sort_order` int, `is_active` bool, `created_at`, `updated_at`, `deleted_at` null.
Index: `(sort_order)` where `deleted_at is null`. Unique partial index on `lower(name)` where `deleted_at is null`.

### products
`id`, `category_id` FK→categories (RESTRICT), `name`, `description` null, `price_paise` int CHECK ≥ 0, `image_path` null, `is_available` bool default true, `sort_order`, `created_at`, `updated_at`, `deleted_at` null.
Indexes: `(category_id, sort_order)`, `(is_available)`; unique partial `(category_id, lower(name))` where not deleted.

### orders
- `id` uuid PK
- `public_id` text UNIQUE (random 22+ chars; used in customer URLs)
- `business_date` date NOT NULL
- `order_number` int NOT NULL
- **UNIQUE (`business_date`, `order_number`)**
- `status` enum: PENDING, ACCEPTED, PREPARING, READY, COMPLETED, CANCELLED (default PENDING)
- `total_paise` int CHECK ≥ 0
- `note` varchar(140) null
- `idempotency_key` uuid NOT NULL **UNIQUE**
- `qr_code_id` FK→qr_codes null (where the customer scanned, future use)
- `created_at`, `updated_at`, `accepted_at`, `ready_at`, `completed_at`, `cancelled_at` (null)
Indexes: `(status, created_at)`, `(created_at)`, `(business_date, status)`, `(updated_at)` (SSE cursor).

### order_items (immutable snapshot)
`id`, `order_id` FK→orders ON DELETE CASCADE, `product_id` FK→products (SET NULL-safe, kept for reference), `product_name` (snapshot), `unit_price_paise` (snapshot), `quantity` int CHECK 1..20, `subtotal_paise` int CHECK = unit×qty (enforced in service + CHECK constraint).
Index: `(order_id)`, `(product_id)`.
Totals invariant: `orders.total_paise = Σ subtotal_paise` (asserted in service, tested).

### qr_codes
`id`, `code` text UNIQUE (short slug, e.g. `main`, `table-1`), `label` text, `is_active` bool, `created_at`. MVP seeds one row: `main` / "Main menu". URL = `/menu` or `/menu?q=<code>`.

### settings
Key/value single-table: `key` text PK, `value` jsonb, `updated_at`. Keys: `shop_name`, `shop_logo_path`, `accepting_orders` (bool), `currency_symbol`, `timezone`, `token_reset` (`daily`|`never`).

### order_counters
`business_date` date PK, `last_number` int NOT NULL. Used only for token allocation.

### Rate limiting
`rate_limits(key text, window_start timestamptz, count int, PK(key, window_start))` — DB-backed so it works across restarts/instances (or in-memory in MVP single instance; decision in Phase 15).

## Relationships
Category 1→N Product · Order 1→N OrderItem · Product 1→N OrderItem (historical) · QRCode 1→N Order (optional).

## Token allocation (critical)
Inside the order transaction:
```sql
INSERT INTO order_counters (business_date, last_number)
VALUES ($1, 1)
ON CONFLICT (business_date)
DO UPDATE SET last_number = order_counters.last_number + 1
RETURNING last_number;
```
- The row lock taken by the upsert serialises concurrent order creations for that day; each gets a distinct number.
- Same transaction as the order insert → rollback also rolls back the increment (no skipped numbers on failure).
- `UNIQUE(business_date, order_number)` guarantees correctness even if code is wrong.
- `UNIQUE(idempotency_key)`: a retry/double click hits the constraint (or pre-check) → return the existing order instead of creating a new one. Race between two identical requests: second one blocks on the unique index, then reads the first order.
- Display format `#` + number (optionally zero-padded). Customers never supply it.

## Price history
Product price edits never touch `order_items`. Old orders show `unit_price_paise` from the snapshot.

## Delete / retention
Soft delete for categories/products. Orders are retained indefinitely in MVP (tiny volume); optional archive job later.

## Seed (see Phase 2 of dev plan)
Categories: Mojito, Fresh Juice, Shakes, Cold Drinks, Snacks; ~20 products (Mango Juice ₹80, Orange ₹70, Watermelon ₹70, Virgin Mojito ₹100, Mint Mojito ₹110, Chocolate Shake ₹120 …); demo orders, one in each status; settings; `main` QR; admin from env.

## Implementation notes (Phase 2)
- Schema: `prisma/schema.prisma`; migration `prisma/migrations/*_init` contains the hand-written partial unique indexes and CHECK constraints. **Do not regenerate/squash the migration without keeping that section.**
- Extra CHECKs beyond the design: name length (category 1–40, product 1–60, after trim), price ≤ ₹10,000, `order_counters.last_number > 0`.
- `rate_limits` table is **not created**; decision deferred to Phase 15 (in-memory limiter is sufficient for a single instance).
- `order_items.product_id` is nullable with `ON DELETE SET NULL` (products are soft-deleted in practice).
- Seed (`npm run db:seed`): idempotent; creates 5 categories / 23 products (Pomegranate Juice marked sold out for demo), settings, `main` QR, the admin from `ADMIN_EMAIL`/`ADMIN_PASSWORD` (never overwrites an existing password) and 5 demo orders, one per active status plus Completed, only when the orders table is empty.
- Tests: `tests/unit/schema-constraints.test.ts` runs against `TEST_DATABASE_URL` (must match `*_test`); the global setup applies migrations to it automatically.
- Helpers added: `lib/server/auth/password.ts` (scrypt), `lib/shared/business-date.ts` (Asia/Kolkata date used for token counters).
