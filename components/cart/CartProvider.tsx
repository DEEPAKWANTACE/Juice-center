"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useReducer } from "react";
import {
  CART_STORAGE_KEY, type CartAction, type CartState, cartCount, cartTotalPaise, emptyCart,
  parseStoredCart, reducer, serializeCart,
} from "@/lib/client/cart";
import { uuid } from "@/lib/shared/uuid";

type Mutation = CartAction extends infer A ? (A extends { key: string } ? Omit<A, "key"> : never) : never;

type Ctx = {
  state: CartState;
  /** false until localStorage has been read (avoids a hydration mismatch / flash of empty cart) */
  ready: boolean;
  count: number;
  totalPaise: number;
  dispatch: (a: Mutation) => void;
};

const CartContext = createContext<Ctx | null>(null);

export function useCart(): Ctx {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used inside <CartProvider>");
  return ctx;
}

function readStorage(): CartState | null {
  try {
    return parseStoredCart(window.localStorage.getItem(CART_STORAGE_KEY));
  } catch {
    return null; // storage blocked (private mode etc.): cart still works in memory
  }
}

// `ready` lives next to the cart so hydration is one atomic update
type Wrapped = { cart: CartState; ready: boolean };
function wrappedReducer(w: Wrapped, a: CartAction): Wrapped {
  return { cart: reducer(w.cart, a), ready: w.ready || a.type === "hydrate" };
}

export default function CartProvider({ children }: { children: React.ReactNode }) {
  const [{ cart: state, ready }, raw] = useReducer(wrappedReducer, undefined, () => ({
    // Placeholder until localStorage is read in the effect below (keeps server/client markup identical)
    cart: emptyCart("00000000-0000-4000-8000-000000000000"),
    ready: false,
  }));

  useEffect(() => {
    raw({ type: "hydrate", state: readStorage() ?? emptyCart(uuid()) });
    // Keep other tabs in sync
    const onStorage = (e: StorageEvent) => {
      if (e.key !== CART_STORAGE_KEY) return;
      raw({ type: "hydrate", state: parseStoredCart(e.newValue) ?? emptyCart(uuid()) });
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  useEffect(() => {
    if (!ready) return;
    try {
      window.localStorage.setItem(CART_STORAGE_KEY, serializeCart(state));
    } catch {
      /* quota/blocked: ignore */
    }
  }, [state, ready]);

  const dispatch = useCallback((a: Mutation) => raw({ ...a, key: uuid() } as CartAction), []);
  const value = useMemo<Ctx>(
    () => ({ state, ready, count: cartCount(state), totalPaise: cartTotalPaise(state), dispatch }),
    [state, ready, dispatch],
  );
  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}
