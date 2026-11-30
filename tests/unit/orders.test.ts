import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { POST as orderRoute } from "@/app/api/orders/route";
import { GET as statusRoute } from "@/app/api/orders/[publicId]/route";
import { createOrder } from "@/lib/server/services/orders";
import { resetAllLimits } from "@/lib/server/rate-limit";
import { orderCreateSchema } from "@/lib/shared/schemas";
import { jsonRequest } from "../helpers/http";
import { resetDb, testDb } from "../helpers/db";

const db = testDb();
const ctx = {} as never;
let juice: string;
let mango: { id: string };
let orange: { id: string };
let seq = 0;
const key = () => `00000000-0000-4000-8000-${String(++seq).padStart(12, "0")}`;

beforeEach(async () => {
  await resetDb(db);
  resetAllLimits();
  juice = (await db.category.create({ data: { name: "Juice" } })).id;
  mango = await db.product.create({ data: { categoryId: juice, name: "Mango Juice", pricePaise: 8000 } });
  orange = await db.product.create({ data: { categoryId: juice, name: "Orange Juice", pricePaise: 7000 } });
});
afterEach(() => vi.useRealTimers());
afterAll(() => db.$disconnect());

const body = (over: Record<string, unknown> = {}) => ({
  idempotencyKey: key(),
  items: [{ productId: mango.id, quantity: 2 }, { productId: orange.id, quantity: 1 }],
  ...over,
});
const post = (b: unknown, ip?: string) => orderRoute(jsonRequest("/api/orders", { body: b, ip }), ctx);
const counter = async () => (await db.orderCounter.findMany()).map((c) => c.lastNumber);

describe("placing an order", () => {
  it("creates an order with server-computed totals and a token", async () => {
    const res = await post(body({ note: "  less sugar " }));
    expect(res.status).toBe(201);
    const { data } = await res.json();
    expect(data).toMatchObject({ orderNumber: 1, status: "PENDING", totalPaise: 23000, note: "less sugar" });
    expect(data.publicId).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(data.items).toEqual([
      { name: "Mango Juice", unitPricePaise: 8000, quantity: 2, subtotalPaise: 16000 },
      { name: "Orange Juice", unitPricePaise: 7000, quantity: 1, subtotalPaise: 7000 },
    ]);
    expect(Object.keys(data)).not.toContain("id");
    expect(Object.keys(data)).not.toContain("idempotencyKey");
  });

  it("keeps items in cart order, every time", async () => {
    const ids = [orange.id, mango.id];
    for (let i = 0; i < 5; i++) {
      const r = await post(body({ items: ids.map((productId) => ({ productId, quantity: 1 })) }));
      expect((await r.json()).data.items.map((x: { name: string }) => x.name)).toEqual(["Orange Juice", "Mango Juice"]);
    }
  });

  it("tokens increase 1,2,3", async () => {
    const nums = [];
    for (let i = 0; i < 3; i++) nums.push((await (await post(body())).json()).data.orderNumber);
    expect(nums).toEqual([1, 2, 3]);
  });

  it("ignores any client-supplied price: such fields are rejected outright", async () => {
    const res = await post(body({ items: [{ productId: mango.id, quantity: 1, unitPricePaise: 1 }] }));
    expect(res.status).toBe(400);
    expect((await post(body({ totalPaise: 1 }))).status).toBe(400);
    expect(await db.order.count()).toBe(0);
  });

  it("keeps the original price after the product price changes", async () => {
    const { data } = await (await post(body())).json();
    await db.product.update({ where: { id: mango.id }, data: { pricePaise: 99900, name: "Renamed" } });
    const got = await (await statusRoute(jsonRequest(`/api/orders/${data.publicId}`, { method: "GET" }), { params: Promise.resolve({ publicId: data.publicId }) })).json();
    expect(got.data.items[0]).toMatchObject({ name: "Mango Juice", unitPricePaise: 8000 });
    expect(got.data.totalPaise).toBe(23000);
  });

  it("prices a new order at the current price", async () => {
    await db.product.update({ where: { id: mango.id }, data: { pricePaise: 9000 } });
    expect((await (await post(body())).json()).data.totalPaise).toBe(25000);
  });

  it("strips control characters from the note and stores empty notes as null", async () => {
    expect((await (await post(body({ note: "a\u0000b\nc\u0007" }))).json()).data.note).toBe("a b c");
    expect((await (await post(body({ note: "   " }))).json()).data.note).toBeNull();
  });

  it("records a valid QR code and ignores unknown/inactive ones", async () => {
    const qr = await db.qrCode.create({ data: { code: "table-1", label: "Table 1" } });
    await db.qrCode.create({ data: { code: "old", label: "Old", isActive: false } });
    const ok = (await (await post(body({ qr: "table-1" }))).json()).data;
    expect((await db.order.findFirstOrThrow({ where: { publicId: ok.publicId } })).qrCodeId).toBe(qr.id);
    for (const c of ["nope", "old"]) {
      const r = await post(body({ qr: c }));
      expect(r.status).toBe(201);
      expect((await db.order.findFirstOrThrow({ where: { publicId: (await r.json()).data.publicId } })).qrCodeId).toBeNull();
    }
  });
});

describe("validation", () => {
  it.each([
    ["no items", { items: [] }],
    ["quantity 0", { items: [{ productId: "6f1d1f0e-8c1a-4b57-9c2b-3a4d5e6f7a8b", quantity: 0 }] }],
    ["quantity 21", { items: [{ productId: "6f1d1f0e-8c1a-4b57-9c2b-3a4d5e6f7a8b", quantity: 21 }] }],
    ["fractional quantity", { items: [{ productId: "6f1d1f0e-8c1a-4b57-9c2b-3a4d5e6f7a8b", quantity: 1.5 }] }],
    ["string quantity", { items: [{ productId: "6f1d1f0e-8c1a-4b57-9c2b-3a4d5e6f7a8b", quantity: "2" }] }],
    ["bad product id", { items: [{ productId: "nope", quantity: 1 }] }],
    ["bad key", { idempotencyKey: "abc" }],
    ["long note", { note: "x".repeat(141) }],
    ["bad qr", { qr: "../etc" }],
    ["unknown field", { isAdmin: true }],
  ])("400 for %s", async (_n, over) => {
    expect((await post(body(over))).status).toBe(400);
    expect(await db.order.count()).toBe(0);
    expect(await counter()).toEqual([]); // nothing consumed
  });
  it("400 for duplicate products and for more than 30 lines", async () => {
    expect((await post(body({ items: [{ productId: mango.id, quantity: 1 }, { productId: mango.id, quantity: 1 }] }))).status).toBe(400);
    const many = Array.from({ length: 31 }, (_, i) => ({ productId: `6f1d1f0e-8c1a-4b57-9c2b-${String(i).padStart(12, "0")}`, quantity: 1 }));
    expect((await post(body({ items: many }))).status).toBe(400);
  });
  it("400 for non-JSON, 413 for an oversized body", async () => {
    expect((await post("not json")).status).toBe(400);
    const big = new Request("http://localhost:3300/api/orders", { method: "POST", headers: { "content-length": "99999", "content-type": "application/json" }, body: "{}" });
    expect((await orderRoute(big, ctx)).status).toBe(413);
  });
  it("the schema accepts a well-formed order", () => {
    expect(orderCreateSchema.safeParse(body()).success).toBe(true);
  });
});

describe("business rules", () => {
  it("422 for sold-out items, reporting which, and consumes no token", async () => {
    await db.product.update({ where: { id: orange.id }, data: { isAvailable: false } });
    const res = await post(body());
    expect(res.status).toBe(422);
    const err = (await res.json()).error;
    expect(err.code).toBe("ITEM_UNAVAILABLE");
    expect(err.details).toEqual([{ productId: orange.id, name: "Orange Juice", reason: "sold_out" }]);
    expect(await db.order.count()).toBe(0);
    expect(await counter()).toEqual([]);
  });
  it("422 for deleted products, hidden categories and unknown ids", async () => {
    await db.product.update({ where: { id: orange.id }, data: { deletedAt: new Date() } });
    expect((await post(body())).status).toBe(422);
    await db.product.update({ where: { id: orange.id }, data: { deletedAt: null } });
    await db.category.update({ where: { id: juice }, data: { isActive: false } });
    expect((await post(body())).status).toBe(422);
    await db.category.update({ where: { id: juice }, data: { isActive: true } });
    const ghost = await post(body({ items: [{ productId: "6f1d1f0e-8c1a-4b57-9c2b-3a4d5e6f7a8b", quantity: 1 }] }));
    expect((await ghost.json()).error.details[0].reason).toBe("not_found");
  });
  it("422 ORDERS_PAUSED when the shop switch is off, and orders resume when it is on", async () => {
    await db.setting.create({ data: { key: "accepting_orders", value: false } });
    const res = await post(body());
    expect(res.status).toBe(422);
    expect((await res.json()).error.code).toBe("ORDERS_PAUSED");
    await db.setting.update({ where: { key: "accepting_orders" }, data: { value: true } });
    expect((await post(body())).status).toBe(201);
  });
});

describe("duplicate submissions and retries", () => {
  it("replays the same order for the same key: 201 then 200, one row, one token", async () => {
    const b = body();
    const first = await post(b);
    const second = await post(b);
    expect(first.status).toBe(201);
    expect(second.status).toBe(200);
    expect((await second.json()).data).toEqual((await first.json()).data);
    expect(await db.order.count()).toBe(1);
    expect(await counter()).toEqual([1]);
  });
  it("409 when a key is reused with a different cart, creating nothing", async () => {
    const b = body();
    await post(b);
    const changed = await post({ ...b, items: [{ productId: mango.id, quantity: 5 }] });
    expect(changed.status).toBe(409);
    expect((await post({ ...b, note: "different" })).status).toBe(409);
    expect(await db.order.count()).toBe(1);
  });
  it("same cart + same key is a replay even if the note field is omitted vs null", async () => {
    const b = body();
    await post(b);
    expect((await post({ ...b, note: null })).status).toBe(200);
  });
  it("10 simultaneous identical submissions create exactly one order with no skipped token", async () => {
    const b = body();
    const results = await Promise.all(Array.from({ length: 10 }, () => post(b)));
    const statuses = results.map((r) => r.status).sort();
    expect(statuses.filter((s) => s === 201)).toHaveLength(1);
    expect(statuses.filter((s) => s === 200)).toHaveLength(9);
    const tokens = new Set(await Promise.all(results.map(async (r) => (await r.json()).data.orderNumber)));
    expect([...tokens]).toEqual([1]);
    expect(await db.order.count()).toBe(1);
    expect(await counter()).toEqual([1]); // the losers' counter bumps were rolled back
    // the next customer gets #2, not #3..#11
    expect((await (await post(body())).json()).data.orderNumber).toBe(2);
  });
});

describe("concurrency and token safety", () => {
  it("50 simultaneous different orders get 50 unique, gapless tokens", async () => {
    // distinct IPs: this test is about token safety, not rate limiting
    const results = await Promise.all(Array.from({ length: 50 }, (_, i) => post(body(), `10.0.0.${i}`)));
    expect(results.every((r) => r.status === 201)).toBe(true);
    const nums = (await Promise.all(results.map(async (r) => (await r.json()).data.orderNumber))).sort((a, b) => a - b);
    expect(nums).toEqual(Array.from({ length: 50 }, (_, i) => i + 1));
    expect(await db.order.count()).toBe(50);
  });

  it("a database failure mid-transaction rolls back the order AND the token (no gap)", async () => {
    // Bypass zod to force a failure at INSERT time, after the counter was already bumped:
    // the note column is VARCHAR(140).
    const bad = { idempotencyKey: key(), items: [{ productId: mango.id, quantity: 1 }], note: "x".repeat(200) };
    await expect(createOrder(bad)).rejects.toThrow();
    expect(await db.order.count()).toBe(0);
    expect(await counter()).toEqual([]);
    expect((await (await post(body())).json()).data.orderNumber).toBe(1);
  });

  it("the token restarts at 1 each shop day (Asia/Kolkata), never colliding", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-30T18:00:00Z")); // 23:30 IST, Nov 30
    const a = (await (await post(body())).json()).data.orderNumber;
    const b = (await (await post(body())).json()).data.orderNumber;
    vi.setSystemTime(new Date("2026-11-30T19:00:00Z")); // 00:30 IST, Dec 1
    const c = (await (await post(body())).json()).data.orderNumber;
    const d = (await (await post(body())).json()).data.orderNumber;
    expect([a, b, c, d]).toEqual([1, 2, 1, 2]);
    expect(await db.order.count()).toBe(4);
  });

  it("orders placed while an admin edits the menu always see a consistent price", async () => {
    const edits = Array.from({ length: 10 }, (_, i) => db.product.update({ where: { id: mango.id }, data: { pricePaise: 8000 + i } }));
    const orders = Array.from({ length: 10 }, (_, i) => post(body(), `10.0.1.${i}`));
    const [, res] = await Promise.all([Promise.all(edits), Promise.all(orders)]);
    for (const r of res) {
      const o = (await r.json()).data;
      const line = o.items[0];
      expect(line.subtotalPaise).toBe(line.unitPricePaise * line.quantity);
      expect(o.totalPaise).toBe(o.items.reduce((n: number, i: { subtotalPaise: number }) => n + i.subtotalPaise, 0));
    }
  });
});

describe("abuse protection", () => {
  it("rate-limits one IP (429 + Retry-After) without affecting another", async () => {
    let last = 0;
    let retry: string | null = null;
    for (let i = 0; i < 61; i++) {
      const r = await post(body(), "7.7.7.7");
      last = r.status;
      retry = r.headers.get("retry-after");
    }
    expect(last).toBe(429);
    expect(Number(retry)).toBeGreaterThan(0);
    expect((await post(body(), "8.8.8.8")).status).toBe(201);
  });
});

describe("GET /api/orders/[publicId]", () => {
  const get = (publicId: string) =>
    statusRoute(jsonRequest(`/api/orders/${publicId}`, { method: "GET" }), { params: Promise.resolve({ publicId }) });

  it("returns the order with no-store caching, and reflects status changes", async () => {
    const { data } = await (await post(body())).json();
    await db.order.update({ where: { publicId: data.publicId }, data: { status: "READY" } });
    const res = await get(data.publicId);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect((await res.json()).data.status).toBe("READY");
  });
  it.each(["short", "../../etc/passwd", "a".repeat(22), "!".repeat(22), "a".repeat(23)])("404 for %s", async (id) => {
    expect((await get(id)).status).toBe(404);
  });
});
