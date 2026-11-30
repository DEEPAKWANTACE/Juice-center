# API Design

Base: `/api`. JSON in/out (`Content-Type: application/json`). Money in paise (integers). Ids are UUIDs. Admin routes require the session cookie; all mutating admin requests also check `Origin`.

## Conventions
Success: `200/201` with `{ data: ... }`. Error: `{ error: { code, message, fields?: {path: msg} } }`.

| Status | code | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` | zod failure (fields populated) |
| 401 | `UNAUTHENTICATED` | no/invalid session |
| 403 | `FORBIDDEN` / `BAD_ORIGIN` | inactive user, bad Origin |
| 404 | `NOT_FOUND` | |
| 409 | `CONFLICT` / `INVALID_TRANSITION` / `CATEGORY_NOT_EMPTY` | |
| 422 | `ITEM_UNAVAILABLE` / `ORDERS_PAUSED` | business-rule failures on order create |
| 429 | `RATE_LIMITED` | with `Retry-After` |
| 500 | `INTERNAL` | generic message only |

## Customer APIs (public)

### GET /api/menu
Response: `{ data: { shop: {name, logoUrl, acceptingOrders}, categories: [{id,name,products:[{id,name,description,pricePaise,imageUrl,isAvailable}]}] } }` (active, non-deleted, ordered). Cacheable (`s-maxage=30, stale-while-revalidate`).
### GET /api/categories · GET /api/products?categoryId=
Subsets of the above for flexibility. Same shape.

### POST /api/orders
Request:
```json
{ "idempotencyKey": "uuid", "qr": "main", "note": "less sugar",
  "items": [ { "productId": "uuid", "quantity": 2 } ] }
```
Validation: `idempotencyKey` uuid; `items` 1..30, unique productId, `quantity` int 1..20; `note` ≤140, trimmed, control chars stripped; unknown keys rejected; client prices ignored.
Response `201` (or `200` if idempotent replay): `{ data: { publicId, orderNumber, status, totalPaise, items:[{name,unitPricePaise,quantity,subtotalPaise}], createdAt } }`.
Errors: 400, 422 `ITEM_UNAVAILABLE` (`details: [{productId, reason}]`), 422 `ORDERS_PAUSED`, 429.
### GET /api/orders/{publicId}
Public read-only status for the confirmation page (no PII exists). Returns same shape as above incl. current `status`. 404 if unknown.

## Admin APIs

### POST /api/admin/login
`{ email, password }` → `200` sets cookie, `{ data:{ user:{id,email,name} } }`. Errors: 400, 401 generic `Invalid email or password`, 429 after repeated failures. Auth: none. `POST /api/admin/logout` clears cookie.

### GET /api/admin/dashboard
`{ data:{ date, counts:{pending,accepted,preparing,ready,completed,cancelled,total}, salesPaise } }` for the current business date (sales = Σ non-cancelled orders; see assumptions).

### GET /api/admin/orders
Query: `status` (comma list), `date` (YYYY-MM-DD), `since` (ISO, for polling), `page`, `pageSize` (≤50). Returns list with items. 
### GET /api/admin/orders/{id}
Full order with items and timestamps.
### PATCH /api/admin/orders/{id}/status
`{ status: "ACCEPTED" }`. Only valid forward transition or CANCELLED. 409 `INVALID_TRANSITION` otherwise (also if two staff click at once: update uses `WHERE status = <expected>`). 
### GET /api/admin/orders/history
Same as list with date range `from`,`to`, `status`, pagination, plus `summary:{count, salesPaise}`.

### Categories
- `POST /api/admin/categories` `{name (1..40), sortOrder?, isActive?}` → 201.
- `PATCH /api/admin/categories/{id}` partial of the same.
- `DELETE /api/admin/categories/{id}` → 409 `CATEGORY_NOT_EMPTY` if it has non-deleted products; else soft delete.

### Products
- `POST /api/admin/products` `{categoryId, name (1..60), description? (≤200), pricePaise (0..1_000_000), imageId?, isAvailable?, sortOrder?}` → 201.
- `PATCH /api/admin/products/{id}` partial.
- `PATCH /api/admin/products/{id}/availability` `{ isAvailable: boolean }` → 200.
- `DELETE /api/admin/products/{id}` soft delete (history preserved).
- `POST /api/admin/upload` multipart `file`; ≤2 MB; jpeg/png/webp by magic bytes → `{ data:{ imageId, url } }`. 400/413/415.

### QR
- `POST /api/admin/qr` `{ code? , label? }` creates/updates a QR record (MVP: `main`).
- `GET /api/admin/qr/{code}?format=png|svg&size=` → image bytes (`Content-Disposition: attachment` with `download=1`).

### Settings
`GET/PATCH /api/admin/settings` `{ shopName?, acceptingOrders?, ... }`.

### Live events
`GET /api/admin/events` → `text/event-stream`: events `order.created`, `order.updated` (payload = order summary), `ping`. Optional `Last-Event-ID`/`since` cursor for catch-up.

### Health
`GET /api/health` → `{ ok: true, db: true }`.

## Authorization
Single role "admin": every `/api/admin/*` except `login` requires a valid, unexpired session whose user is `is_active`. Public routes never return admin-only fields.

## Implementation notes (P8/P9)
- `POST /api/orders` returns **201** for a new order and **200** for an idempotent replay of the same key + same cart. Same key + different cart → **409 CONFLICT**.
- Body limit 16 KB (413). Rate limit 60/10 min/IP (429 + `Retry-After`).
- `422 ITEM_UNAVAILABLE.details` = `[{ productId, name | null, reason: "sold_out" | "not_found" }]`.
- Order DTO deliberately omits the internal `id` and `idempotencyKey`; customers only ever see `publicId`.
- `GET /api/orders/{publicId}`: `Cache-Control: no-store`; malformed ids are 404.

## Implementation notes (P11/P12)
- `PATCH /api/admin/orders/{id}/status` is a **conditional update** (`WHERE status = <required previous>`), so concurrent taps can't both win; the loser gets `409 INVALID_TRANSITION` with `details.currentStatus`. Body: `ACCEPTED | PREPARING | READY | COMPLETED | CANCELLED` (never `PENDING`).
- `GET /api/admin/dashboard` returns `{date, asOf, counts, salesPaise, activeOrders[]}`. `asOf` is the **server** clock and seeds the live feed cursor (tablet clocks can't be trusted). `activeOrders` includes active orders from any day.
- **Live feed** `GET /api/admin/events` (SSE). Event `order` with payload `{ kind: "created" | "updated", order }` (replaces the draft's `order.created/updated` names); `ping` every 25 s; `unauthorized` ends the stream. Cursor via `Last-Event-ID` or `?since=`. Each tick re-reads rows changed in the last **15 s before the cursor** and de-dupes per connection, so late-committing transactions are never lost. Max 20 concurrent streams (429 beyond). Auth is re-checked every 60 s.
- Client fallback: stream refused/blocked → poll `GET /api/admin/orders?since=` every 5 s and retry SSE every 10 s; a watchdog replaces a stream silent for 60 s; reconnect + catch-up on tab wake and network return.
