import { describe, expect, it } from "vitest";
import {
  MAX_LINES, MAX_QTY, NOTE_MAX, type CartItem, type CartState, cartCount, cartTotalPaise, emptyCart,
  parseStoredCart, reconcileCart, reducer, serializeCart,
} from "@/lib/client/cart";
import { uuid } from "@/lib/shared/uuid";

const id = (n: number) => `6f1d1f0e-8c1a-4b57-9c2b-${String(n).padStart(12, "0")}`;
const item = (n: number, price = 8000) => ({ productId: id(n), name: `P${n}`, pricePaise: price, imageUrl: null });
const k = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
let seq = 0;
const key = () => k(++seq);
const start = () => emptyCart(k(0));
const add = (s: CartState, n: number, price?: number) => reducer(s, { type: "add", item: item(n, price), key: key() });

describe("quantities", () => {
  it("adds, increments, decrements and removes at zero", () => {
    let s = add(start(), 1);
    expect(s.items[0].quantity).toBe(1);
    s = add(s, 1); // adding an existing product increments
    expect(s.items).toHaveLength(1);
    expect(s.items[0].quantity).toBe(2);
    s = reducer(s, { type: "decrement", productId: id(1), key: key() });
    expect(s.items[0].quantity).toBe(1);
    s = reducer(s, { type: "decrement", productId: id(1), key: key() });
    expect(s.items).toHaveLength(0);
  });
  it("caps a line at MAX_QTY", () => {
    let s = add(start(), 1);
    for (let i = 0; i < 50; i++) s = reducer(s, { type: "increment", productId: id(1), key: key() });
    expect(s.items[0].quantity).toBe(MAX_QTY);
  });
  it("caps the number of lines", () => {
    let s = start();
    for (let i = 1; i <= MAX_LINES + 5; i++) s = add(s, i);
    expect(s.items).toHaveLength(MAX_LINES);
  });
  it("remove deletes the whole line; restore brings it back once", () => {
    let s = add(add(start(), 1), 1);
    const removed = s.items[0];
    s = reducer(s, { type: "remove", productId: id(1), key: key() });
    expect(s.items).toHaveLength(0);
    s = reducer(s, { type: "restore", item: removed, key: key() });
    s = reducer(s, { type: "restore", item: removed, key: key() });
    expect(s.items).toEqual([removed]);
  });
  it("ignores increments/decrements for products not in the cart", () => {
    const s = add(start(), 1);
    expect(reducer(s, { type: "increment", productId: id(9), key: key() }).items).toEqual(s.items);
    expect(reducer(s, { type: "decrement", productId: id(9), key: key() }).items).toEqual(s.items);
  });
  it("computes count and total", () => {
    let s = add(add(add(start(), 1, 7000), 1, 7000), 2, 10000);
    expect(cartCount(s)).toBe(3);
    expect(cartTotalPaise(s)).toBe(24000);
    s = reducer(s, { type: "clear", key: key() });
    expect(cartCount(s)).toBe(0);
    expect(cartTotalPaise(s)).toBe(0);
  });
});

describe("note", () => {
  it("truncates to the max length", () => {
    const s = reducer(start(), { type: "setNote", note: "x".repeat(NOTE_MAX + 50), key: key() });
    expect(s.note).toHaveLength(NOTE_MAX);
  });
});

describe("idempotency key", () => {
  it("changes on every content change so edits are never mistaken for retries", () => {
    const s0 = start();
    const s1 = add(s0, 1);
    const s2 = reducer(s1, { type: "increment", productId: id(1), key: key() });
    const s3 = reducer(s2, { type: "setNote", note: "hi", key: key() });
    expect(new Set([s0, s1, s2, s3].map((s) => s.idempotencyKey)).size).toBe(4);
  });
  it("stays the same when nothing changed (hydrate / no-op)", () => {
    const s = add(start(), 1);
    expect(reducer(s, { type: "increment", productId: id(9), key: s.idempotencyKey }).idempotencyKey).toBe(s.idempotencyKey);
  });
  it("clear starts a fresh key", () => {
    const s = add(start(), 1);
    expect(reducer(s, { type: "clear", key: k(99) }).idempotencyKey).toBe(k(99));
  });
});

describe("localStorage persistence", () => {
  const good = () => add(add(start(), 1), 2);
  it("round-trips", () => {
    const s = { ...good(), note: "less sugar", idempotencyKey: uuid() };
    expect(parseStoredCart(serializeCart(s))).toEqual(s);
  });
  it.each([
    ["null", null], ["empty", ""], ["not json", "{oops"], ["wrong version", JSON.stringify({ v: 2, state: {} })],
    ["array", "[]"], ["null json", "null"],
  ])("returns null for %s", (_n, raw) => expect(parseStoredCart(raw)).toBeNull());

  const tamper = (mut: (s: { state: { items: Record<string, unknown>[]; note: string; idempotencyKey: string } }) => void) => {
    const obj = JSON.parse(serializeCart({ ...good(), idempotencyKey: uuid() }));
    mut(obj);
    return parseStoredCart(JSON.stringify(obj));
  };
  it("rejects tampered values", () => {
    expect(tamper((o) => { o.state.items[0].quantity = 9999; })).toBeNull();
    expect(tamper((o) => { o.state.items[0].quantity = 0; })).toBeNull();
    expect(tamper((o) => { o.state.items[0].quantity = 1.5; })).toBeNull();
    expect(tamper((o) => { o.state.items[0].pricePaise = -5; })).toBeNull();
    expect(tamper((o) => { o.state.items[0].productId = "../../etc"; })).toBeNull();
    expect(tamper((o) => { o.state.items[0].name = "x".repeat(500); })).toBeNull();
    expect(tamper((o) => { o.state.idempotencyKey = "abc"; })).toBeNull();
    expect(tamper((o) => { o.state.note = "x".repeat(NOTE_MAX + 1); })).toBeNull();
    expect(tamper((o) => { o.state.items = Array.from({ length: MAX_LINES + 1 }, (_, i) => ({ ...o.state.items[0], productId: id(i + 100) })); })).toBeNull();
  });
  it("rejects duplicate lines", () => {
    expect(tamper((o) => { o.state.items[1].productId = o.state.items[0].productId; })).toBeNull();
  });
});

describe("reconcileCart", () => {
  const items: CartItem[] = [
    { ...item(1, 8000), quantity: 2 },
    { ...item(2, 7000), quantity: 1 },
    { ...item(3, 5000), quantity: 3 },
  ];
  const live = (over: Record<number, Partial<{ pricePaise: number; isAvailable: boolean; name: string }>> = {}) =>
    [1, 2].map((n) => ({ id: id(n), name: `P${n}`, pricePaise: n === 1 ? 8000 : 7000, imageUrl: null, isAvailable: true, ...over[n] }));

  it("drops removed and sold-out products and reports them", () => {
    const r = reconcileCart(items, live({ 2: { isAvailable: false } }));
    expect(r.items.map((i) => i.productId)).toEqual([id(1)]);
    expect(r.changes.join()).toMatch(/P2.*no longer available/);
    expect(r.changes.join()).toMatch(/P3.*no longer available/);
  });
  it("updates changed prices (keeping quantity) and reports them", () => {
    const r = reconcileCart(items, live({ 1: { pricePaise: 9000 } }));
    expect(r.items.find((i) => i.productId === id(1))).toMatchObject({ pricePaise: 9000, quantity: 2 });
    expect(r.changes.join()).toMatch(/price of P1 changed/);
  });
  it("reports nothing when the cart matches the menu", () => {
    const r = reconcileCart(items.slice(0, 2), live());
    expect(r.changes).toEqual([]);
    expect(r.items).toEqual(items.slice(0, 2));
  });
  it("silently refreshes renamed products", () => {
    const r = reconcileCart(items.slice(0, 1), live({ 1: { name: "Mango Juice (Large)" } }));
    expect(r.items[0].name).toBe("Mango Juice (Large)");
    expect(r.changes).toEqual([]);
  });
});

describe("uuid()", () => {
  it("looks like a v4 uuid and is unique", () => {
    const a = uuid();
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(uuid()).not.toBe(a);
  });
});
