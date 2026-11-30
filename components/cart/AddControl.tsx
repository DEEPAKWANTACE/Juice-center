"use client";

import { useCart } from "./CartProvider";
import { lineQty, MAX_QTY } from "@/lib/client/cart";

type P = { id: string; name: string; pricePaise: number; imageUrl: string | null };

export default function AddControl({ product }: { product: P }) {
  const { state, ready, dispatch } = useCart();
  const qty = ready ? lineQty(state, product.id) : 0;
  const circle = "flex h-11 w-11 items-center justify-center rounded-full text-xl font-semibold";

  if (qty === 0) {
    return (
      <button
        onClick={() => dispatch({ type: "add", item: { productId: product.id, name: product.name, pricePaise: product.pricePaise, imageUrl: product.imageUrl } })}
        aria-label={`Add ${product.name} to cart`}
        className="min-w-[4.5rem] rounded-full border-2 border-orange-600 px-5 py-2 text-sm font-bold text-orange-700 active:bg-orange-50"
      >
        Add
      </button>
    );
  }
  return (
    <div className="flex items-center gap-1 rounded-full bg-orange-600 p-0.5 text-white" role="group" aria-label={`${product.name} quantity`}>
      <button onClick={() => dispatch({ type: "decrement", productId: product.id })} aria-label={`Remove one ${product.name}`} className={circle}>−</button>
      <span aria-live="polite" className="min-w-6 text-center font-bold">{qty}</span>
      <button
        onClick={() => dispatch({ type: "increment", productId: product.id })}
        disabled={qty >= MAX_QTY}
        aria-label={`Add one more ${product.name}`}
        className={`${circle} disabled:opacity-40`}
      >+</button>
    </div>
  );
}
