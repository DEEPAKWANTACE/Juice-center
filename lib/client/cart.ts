import { z } from "zod";

export const MAX_QTY = 20;
export const MAX_LINES = 30;
export const NOTE_MAX = 140;
export const CART_STORAGE_KEY = "cart:v1";

export type CartItem = {
  productId: string;
  name: string;
  pricePaise: number;
  imageUrl: string | null;
  quantity: number;
};
export type CartState = {
  items: CartItem[];
  note: string;
  /** Regenerated on every content change, so a retry of an unchanged cart reuses the key. */
  idempotencyKey: string;
};

type Keyed = { key: string };
export type CartAction =
  | ({ type: "add"; item: Omit<CartItem, "quantity"> } & Keyed)
  | ({ type: "increment"; productId: string } & Keyed)
  | ({ type: "decrement"; productId: string } & Keyed)
  | ({ type: "remove"; productId: string } & Keyed)
  | ({ type: "restore"; item: CartItem } & Keyed)
  | ({ type: "setNote"; note: string } & Keyed)
  | ({ type: "clear" } & Keyed)
  | { type: "hydrate"; state: CartState }
  | ({ type: "reconcile"; items: CartItem[] } & Keyed);

export const emptyCart = (key: string): CartState => ({ items: [], note: "", idempotencyKey: key });

export function reducer(state: CartState, a: CartAction): CartState {
  switch (a.type) {
    case "hydrate":
      return a.state;
    case "add": {
      const existing = state.items.find((i) => i.productId === a.item.productId);
      if (existing) return reducer(state, { type: "increment", productId: a.item.productId, key: a.key });
      if (state.items.length >= MAX_LINES) return state;
      return { ...state, idempotencyKey: a.key, items: [...state.items, { ...a.item, quantity: 1 }] };
    }
    case "restore": {
      if (state.items.some((i) => i.productId === a.item.productId) || state.items.length >= MAX_LINES) return state;
      return { ...state, idempotencyKey: a.key, items: [...state.items, a.item] };
    }
    case "increment":
      return {
        ...state,
        idempotencyKey: a.key,
        items: state.items.map((i) => (i.productId === a.productId ? { ...i, quantity: Math.min(MAX_QTY, i.quantity + 1) } : i)),
      };
    case "decrement":
      return {
        ...state,
        idempotencyKey: a.key,
        items: state.items
          .map((i) => (i.productId === a.productId ? { ...i, quantity: i.quantity - 1 } : i))
          .filter((i) => i.quantity > 0),
      };
    case "remove":
      return { ...state, idempotencyKey: a.key, items: state.items.filter((i) => i.productId !== a.productId) };
    case "setNote":
      return { ...state, idempotencyKey: a.key, note: a.note.slice(0, NOTE_MAX) };
    case "clear":
      return emptyCart(a.key);
    case "reconcile":
      return { ...state, idempotencyKey: a.key, items: a.items };
  }
}

export const cartCount = (s: CartState) => s.items.reduce((n, i) => n + i.quantity, 0);
export const cartTotalPaise = (s: CartState) => s.items.reduce((n, i) => n + i.quantity * i.pricePaise, 0);
export const lineQty = (s: CartState, productId: string) => s.items.find((i) => i.productId === productId)?.quantity ?? 0;

// ---- Persistence: localStorage is untrusted input, so validate it like any other ----

const storedSchema = z.object({
  v: z.literal(1),
  state: z.object({
    items: z
      .array(
        z.object({
          productId: z.uuid(),
          name: z.string().max(60),
          pricePaise: z.number().int().min(0).max(1_000_000),
          imageUrl: z.string().max(200).nullable(),
          quantity: z.number().int().min(1).max(MAX_QTY),
        }),
      )
      .max(MAX_LINES),
    note: z.string().max(NOTE_MAX),
    idempotencyKey: z.uuid(),
  }),
});

export function serializeCart(state: CartState): string {
  return JSON.stringify({ v: 1, state });
}

/** Returns null for anything missing, corrupt, tampered or from another version. */
export function parseStoredCart(raw: string | null): CartState | null {
  if (!raw) return null;
  try {
    const parsed = storedSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return null;
    const ids = new Set(parsed.data.state.items.map((i) => i.productId));
    if (ids.size !== parsed.data.state.items.length) return null; // duplicate lines
    return parsed.data.state;
  } catch {
    return null;
  }
}

// ---- Reconcile against the live menu (prices change, items sell out) ----

export type LiveProduct = { id: string; name: string; pricePaise: number; imageUrl: string | null; isAvailable: boolean };

export function reconcileCart(items: CartItem[], live: LiveProduct[]): { items: CartItem[]; changes: string[] } {
  const byId = new Map(live.map((p) => [p.id, p]));
  const changes: string[] = [];
  const next: CartItem[] = [];
  for (const item of items) {
    const p = byId.get(item.productId);
    if (!p || !p.isAvailable) {
      changes.push(`${item.name} is no longer available and was removed`);
      continue;
    }
    if (p.pricePaise !== item.pricePaise) changes.push(`The price of ${p.name} changed`);
    next.push({ ...item, name: p.name, pricePaise: p.pricePaise, imageUrl: p.imageUrl });
  }
  return { items: next, changes };
}
