# UI/UX Plan

Principles: mobile-first, zero-learning-curve, no popups/forms beyond the cart, big tap targets (≥44px), high contrast, readable at arm's length on a counter tablet. Priority: function > reliability > security > performance > UX > polish.

## Customer (390px phone first)
**Header** (sticky): logo · shop name · cart button with count badge.
**Category bar** (sticky below header): horizontally scrollable chips; active chip follows scroll.
**Menu**: category sections; product row = image (square, lazy) · name · short description (2 lines) · **₹ price** · **Add** button → becomes `− 2 +` stepper once added. Sold-out: greyed, "Sold out" tag, no button.
**Cart bar**: floating bottom bar "View cart · 3 items · ₹260" appears after first add.
**Cart** (page/sheet): lines with image thumb, name, stepper, line price; remove via stepper to 0 (with undo); total; optional note (collapsed, single line); big **Place Order** button. Empty state: "Your cart is empty, browse the menu".
**Confirmation**: check icon · "Order placed successfully" · "Your token" **#104** (very large) · "Please wait while your order is prepared." · live status chip (Received → Preparing → Ready) · "Back to menu". Same token shown again on reload.
**States**: skeleton loaders for menu; error with Retry; "Ordering paused, please tell the staff" when disabled; offline banner.
**Menu-only users** never see friction: Add is a small button, cart bar hidden until used.

## Admin (tablet landscape 1024×768 primary; works on phone and desktop)
**Nav**: left rail (tablet/desktop) / bottom bar (phone): Orders · Menu (Categories, Products) · History · QR · Settings, logout.
**Dashboard `/admin`**: stat tiles: Today's Orders · Pending · Preparing · Ready · Completed · Today's Sales. Below: live order board.
**Live order board**: columns by status (New | Preparing | Ready) on wide screens; single list with status tabs on phone. Order card:
```
┌ NEW ORDER ───────── 2 min ago ┐
│ #104                          │
│ 2 × Mango Juice               │
│ 1 × Mojito                    │
│ Note: less sugar              │
│ Total: ₹260                   │
│ [        ACCEPT        ]  ⋯   │
└───────────────────────────────┘
```
One big primary button shows only the *next* action (Accept → Preparing → Ready → Completed). Cancel lives in the `⋯` menu with confirm. Status colours: Pending amber, Accepted blue, Preparing violet, Ready green, Completed grey, Cancelled red (always with text label; never colour alone).
**New-order alert**: card slides in highlighted, banner "New order #104", tab-title `(1) Orders`, optional beep + browser notification (toggle in header; remembered).
**Connection indicator**: small "Live" dot; turns amber "Reconnecting…".
**Products**: searchable list with big availability switch per row (instant); form drawer for add/edit with image upload preview. **Categories**: simple list, reorder arrows.
**History**: date picker, status filter, table (stacked cards on phone), totals row.
**QR**: preview, Download PNG / SVG, "Print" tip (suggest sizes).
**Login**: email, password, show-password toggle, generic error.

## Accessibility & responsive
Semantic buttons/labels, focus rings, `aria-live` for order alerts and cart totals, `prefers-reduced-motion` respected. Breakpoints: `<640` phone, `640–1024` tablet, `>1024` desktop. Touch-friendly; no hover-only controls.

## Visual direction
Fresh and simple: warm off-white background, a single vivid accent (citrus orange or green), rounded cards, food photography as the colour. Geist font already in scaffold. Polish is last priority.
