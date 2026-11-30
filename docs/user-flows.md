# User Flows

## Flow 1: Customer menu (read only)
Scan QR → `/menu` → (sticky category chips) tap category → scroll products → see price/image/availability → optionally tap **Add**.
- Empty/failed load: friendly retry state. Sold-out items visible but disabled.

## Flow 2: Customer order
Scan QR → `/menu` → Add items → floating cart bar "View cart (3) ₹260" → `/cart` (or bottom sheet) → review items, +/-/remove → **Place Order** → client sends `POST /api/orders` with a per-cart `idempotencyKey` → server creates order + token → redirect to `/order/{publicId}` → "Order placed! Your token **#104**. Please wait while your order is prepared." → cart cleared.
- Double tap: button disabled while pending; server dedupes by idempotency key.
- Network failure: keep cart, show "Couldn't place order, try again" (same key, safe retry).
- Refresh on confirmation: page reloads from `publicId`; token still visible.
- Shop not accepting orders: Place Order replaced by "Ordering is paused, please tell the staff".
- Item became unavailable/price changed between add and submit: server rejects with item list; UI refreshes cart and explains.

## Flow 3: Staff
`/admin/login` → `/admin` dashboard (counts, today's sales) → new order appears at top with highlight + sound (if enabled) → open order → **Accept** → **Preparing** → **Ready** → **Completed**.
- Only the next valid status is shown as the primary button; **Cancel** is secondary with confirm.
- Dashboard reconnects automatically if the live connection drops, and falls back to polling.

## Flow 4: Menu only
Scan QR → browse → check price → tell staff verbally. No account, no cart needed; nothing is stored server-side.

## Flow 5: Admin menu management
Admin → Categories (add/edit/reorder/delete) → Products (add with image, edit, toggle availability) → changes visible on `/menu` immediately (short cache revalidated on change).

## Flow 6: QR generation
Admin → QR page → shows menu URL → Download PNG/SVG (A4 print sheet optional later) → print and place at 8–10 spots.
