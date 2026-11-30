# Requirements

Product: a QR digital menu for a small juice/food shop. **The menu is the product; ordering is an optional convenience.** No customer accounts, login, OTP, or app. "Token" = order number only.

## A. MVP / Must Have

### Customer (public, no login)
- C1 QR opens `/menu` directly on a phone.
- C2 Browse categories (sticky category bar / jump links).
- C3 Products with image, name, price, short description.
- C4 Availability: unavailable items shown greyed with "Sold out", cannot be added.
- C5 Cart: add, +/- quantity, remove, running total; persisted in `localStorage`.
- C6 Place order (optional name/note is *not* required; see assumptions).
- C7 Server-generated order token (e.g. `#104`) shown immediately.
- C8 Confirmation screen that survives refresh (public order page by opaque id).
- C9 Menu works fully with ordering disabled (shop toggle) or JS-light.

### Admin (staff, authenticated)
- A1 Login/logout (email + password).
- A2 Dashboard: today's counts by status + today's sales.
- A3 Live new-order notification (visual indicator, optional sound/browser notification).
- A4 Order list (filter by status) and order details.
- A5 Status flow: Pending → Accepted → Preparing → Ready → Completed (plus Cancelled).
- A6 Category CRUD (+ ordering).
- A7 Product CRUD (+ image upload, price, category, description).
- A8 One-tap product availability toggle.
- A9 Order history (date filter, paginated).
- A10 QR code generation/download (PNG + SVG) for the menu URL.
- A11 Shop toggle: "Accepting orders" on/off (kill-switch for spam/closing).

## B. Nice to Have (only if cheap, after MVP is accepted)
- Cancel reason on orders; print-friendly order ticket.
- Auto-refresh of customer order-status page (read-only polling).
- Drag-to-reorder categories/products.
- Veg/non-veg badge.
- Dark mode on admin.

## C. Future Features (architecture must not block them)
- QR-specific locations (Table 1, Counter, Outdoor…) via `qr_codes.label` + `?q=<code>` stored on the order.
- Multiple staff users/roles.
- Online payment, SMS/WhatsApp notifications.
- Reports/analytics, item modifiers (size, sugar level), discounts/tax, multi-language.

## D. Explicitly Out of Scope
Mobile app, customer registration/login/OTP, payments, delivery, table-management system, inventory/stock counts, loyalty, SMS/WhatsApp, multi-shop/multi-tenant, microservices.

## Non-functional
- Mobile-first, tablet mandatory for admin. Menu first paint < 2s on 4G; images lazy-loaded.
- Reliability: no duplicate tokens; no duplicate orders on double-tap/retry.
- Security: see `architecture.md` §Security.
- Currency INR (₹), integer storage.
