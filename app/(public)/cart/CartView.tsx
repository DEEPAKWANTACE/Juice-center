"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useCart } from "@/components/cart/CartProvider";
import ProductImage from "@/components/menu/ProductImage";
import { MAX_QTY, NOTE_MAX, reconcileCart, type CartItem, type LiveProduct } from "@/lib/client/cart";
import { formatPaise } from "@/lib/shared/money";
import { ApiError, apiFetch } from "@/lib/client/api";
import { QR_STORAGE_KEY } from "@/components/menu/QrCapture";

function readQr(): string | undefined {
  try { return sessionStorage.getItem(QR_STORAGE_KEY) ?? undefined; } catch { return undefined; }
}

export default function CartView() {
  const { state, ready, totalPaise, dispatch } = useCart();
  const [notices, setNotices] = useState<string[]>([]);
  const [undo, setUndo] = useState<CartItem | null>(null);
  const [accepting, setAccepting] = useState(true);
  const [placing, setPlacing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const checked = useRef(false);
  const placingRef = useRef(false);
  const router = useRouter();

  // Compare the cart with the live menu (prices change, items sell out, ordering may be paused)
  const syncWithMenu = useCallback(async () => {
    try {
      const res = await fetch("/api/menu", { cache: "no-store" });
      if (!res.ok) return;
      const menu = (await res.json()).data;
      setAccepting(menu.shop.acceptingOrders);
      const live: LiveProduct[] = menu.categories.flatMap((c: { products: LiveProduct[] }) => c.products);
      const { items, changes } = reconcileCart(state.items, live);
      if (changes.length > 0) {
        dispatch({ type: "reconcile", items });
        setNotices(changes);
      }
    } catch {
      /* offline: keep the cart as is; the server re-validates on order anyway */
    }
  }, [state.items, dispatch]);

  useEffect(() => {
    if (!ready || checked.current || state.items.length === 0) return;
    checked.current = true;
    void syncWithMenu();
  }, [ready, state.items.length, syncWithMenu]);

  async function placeOrder() {
    if (placingRef.current) return; // guards double taps before React re-renders
    placingRef.current = true;
    setPlacing(true);
    setError(null);
    try {
      const order = await apiFetch<{ publicId: string }>("/api/orders", {
        method: "POST",
        body: {
          idempotencyKey: state.idempotencyKey,
          qr: readQr(),
          note: state.note || undefined,
          items: state.items.map((i) => ({ productId: i.productId, quantity: i.quantity })),
        },
      });
      dispatch({ type: "clear" });
      router.replace(`/order/${order.publicId}`);
      return; // keep the button disabled while navigating
    } catch (e) {
      if (!(e instanceof ApiError)) setError("Something went wrong. Please try again.");
      else if (e.code === "ITEM_UNAVAILABLE") {
        await syncWithMenu();
        setError("Some items just ran out. We've updated your cart, please review it and try again.");
      } else if (e.code === "ORDERS_PAUSED") {
        setAccepting(false);
      } else if (e.code === "CONFLICT") {
        dispatch({ type: "setNote", note: state.note }); // fresh idempotency key
        setError(e.message);
      } else if (e.code === "NETWORK") {
        setError("Couldn't reach the shop. Your cart is safe, tap Place Order to try again.");
      } else if (e.code === "RATE_LIMITED") {
        setError("Too many orders from this connection. Please wait a few minutes or tell our staff.");
      } else setError(e.message);
    }
    placingRef.current = false;
    setPlacing(false);
  }

  const circle = "flex h-11 w-11 items-center justify-center rounded-full border border-zinc-300 text-lg disabled:opacity-40";

  return (
    <div className="min-h-screen bg-orange-50/40">
      <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-orange-100 bg-white px-4 py-3">
        <Link href="/menu" aria-label="Back to menu" className="flex h-11 w-11 items-center justify-center rounded-full bg-orange-50 text-xl">←</Link>
        <h1 className="text-lg font-bold">Your cart</h1>
      </header>

      <main className="mx-auto max-w-2xl px-4 pb-32 pt-4">
        {undo && (
          <div role="status" className="mb-3 flex items-center justify-between rounded-xl bg-zinc-800 px-4 py-3 text-sm text-white">
            <span>Removed {undo.name}</span>
            <button className="font-semibold underline" onClick={() => { dispatch({ type: "restore", item: undo }); setUndo(null); }}>Undo</button>
          </div>
        )}
        {!ready ? (
          <div aria-busy="true" className="h-24 animate-pulse rounded-xl bg-orange-100" />
        ) : state.items.length === 0 ? (
          <div className="py-16 text-center">
            <p className="text-lg font-semibold">Your cart is empty</p>
            <p className="mt-1 text-zinc-600">Browse the menu and tap Add on anything you like.</p>
            <Link href="/menu" className="mt-5 inline-block rounded-xl bg-orange-600 px-6 py-3 font-semibold text-white">View menu</Link>
          </div>
        ) : (
          <>
            {notices.length > 0 && (
              <div role="status" className="mb-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
                {notices.map((n) => <p key={n}>{n}</p>)}
              </div>
            )}
            <ul className="divide-y divide-orange-100 rounded-2xl bg-white px-3 shadow-sm">
              {state.items.map((i) => (
                <li key={i.productId} className="flex items-center gap-3 py-3">
                  <ProductImage src={i.imageUrl} name={i.name} />
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold leading-snug">{i.name}</div>
                    <div className="text-sm text-zinc-600">{formatPaise(i.pricePaise)} each</div>
                    <div className="mt-2 flex items-center gap-2">
                      <button
                        className={circle}
                        aria-label={i.quantity === 1 ? `Remove ${i.name}` : `Remove one ${i.name}`}
                        onClick={() => {
                          if (i.quantity === 1) setUndo(i);
                          dispatch({ type: "decrement", productId: i.productId });
                        }}
                      >−</button>
                      <span aria-live="polite" className="min-w-6 text-center font-bold">{i.quantity}</span>
                      <button className={circle} disabled={i.quantity >= MAX_QTY} aria-label={`Add one more ${i.name}`}
                        onClick={() => dispatch({ type: "increment", productId: i.productId })}>+</button>
                    </div>
                  </div>
                  <div className="font-bold">{formatPaise(i.quantity * i.pricePaise)}</div>
                </li>
              ))}
            </ul>


            <details className="mt-4 rounded-xl bg-white p-3 shadow-sm">
              <summary className="cursor-pointer text-sm font-medium">Add a note for the kitchen (optional)</summary>
              <input
                value={state.note}
                onChange={(e) => dispatch({ type: "setNote", note: e.target.value })}
                maxLength={NOTE_MAX}
                placeholder="e.g. less sugar"
                aria-label="Note for the kitchen"
                className="mt-2 w-full rounded-lg border border-zinc-300 px-3 py-3"
              />
            </details>

            <div className="mt-4 flex items-center justify-between rounded-xl bg-white p-4 text-lg font-bold shadow-sm">
              <span>Total</span>
              <span>{formatPaise(totalPaise)}</span>
            </div>

            <p role="alert" aria-live="polite" className="mt-3 min-h-5 text-sm text-red-700">{error}</p>
            {!accepting && (
              <p role="status" className="mt-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
                Online ordering is paused right now. Please tell our staff what you&apos;d like. Your cart is saved.
              </p>
            )}
          </>
        )}
      </main>

      {ready && state.items.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-orange-100 bg-white p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <button
            onClick={placeOrder}
            disabled={placing || !accepting}
            className="mx-auto flex w-full max-w-2xl items-center justify-between rounded-2xl bg-orange-600 px-5 py-4 text-lg font-bold text-white disabled:bg-zinc-300 disabled:text-zinc-600"
          >
            <span>{placing ? "Placing order…" : "Place Order"}</span>
            <span>{formatPaise(totalPaise)}</span>
          </button>
        </div>
      )}
    </div>
  );
}
