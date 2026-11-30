import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { resetDb, testDb } from "../helpers/db";

const db = testDb();
const day = new Date("2026-11-30T00:00:00Z");
const nextDay = new Date("2026-12-01T00:00:00Z");

async function category(name = "Juice") {
  return db.category.create({ data: { name } });
}
async function product(categoryId: string, name = "Mango", pricePaise = 8000) {
  return db.product.create({ data: { categoryId, name, pricePaise } });
}
function order(over: Record<string, unknown> = {}) {
  return db.order.create({
    data: {
      publicId: randomUUID(),
      businessDate: day,
      orderNumber: 1,
      totalPaise: 0,
      idempotencyKey: randomUUID(),
      ...over,
    },
  });
}

beforeEach(() => resetDb(db));
afterAll(() => db.$disconnect());

describe("order tokens", () => {
  it("rejects a duplicate (business_date, order_number)", async () => {
    await order();
    await expect(order()).rejects.toThrow();
  });
  it("allows the same number on a different day", async () => {
    await order();
    await expect(order({ businessDate: nextDay })).resolves.toBeTruthy();
  });
  it("rejects order_number <= 0", async () => {
    await expect(order({ orderNumber: 0 })).rejects.toThrow();
  });
  it("rejects a duplicate idempotency key", async () => {
    const key = randomUUID();
    await order({ idempotencyKey: key });
    await expect(order({ orderNumber: 2, idempotencyKey: key })).rejects.toThrow();
  });
  it("rejects a duplicate public_id", async () => {
    await order({ publicId: "abc" });
    await expect(order({ orderNumber: 2, publicId: "abc" })).rejects.toThrow();
  });
  it("rejects negative totals", async () => {
    await expect(order({ totalPaise: -1 })).rejects.toThrow();
  });
});

describe("order items", () => {
  const item = (orderId: string, over: Record<string, unknown> = {}) =>
    db.orderItem.create({
      data: { orderId, productName: "Mango", unitPricePaise: 8000, quantity: 2, subtotalPaise: 16000, ...over },
    });

  it("accepts a consistent snapshot", async () => {
    const o = await order();
    await expect(item(o.id)).resolves.toBeTruthy();
  });
  it("rejects subtotal != unit * quantity", async () => {
    const o = await order();
    await expect(item(o.id, { subtotalPaise: 1 })).rejects.toThrow();
  });
  it.each([0, 21, -1])("rejects quantity %i", async (q) => {
    const o = await order();
    await expect(item(o.id, { quantity: q, subtotalPaise: 8000 * q })).rejects.toThrow();
  });
  it("keeps the original price after the product price changes", async () => {
    const p = await product((await category()).id);
    const o = await order();
    await item(o.id, { productId: p.id });
    await db.product.update({ where: { id: p.id }, data: { pricePaise: 9999 } });
    const stored = await db.orderItem.findFirstOrThrow({ where: { orderId: o.id } });
    expect(stored.unitPricePaise).toBe(8000);
  });
  it("cascades delete from order", async () => {
    const o = await order();
    await item(o.id);
    await db.order.delete({ where: { id: o.id } });
    expect(await db.orderItem.count()).toBe(0);
  });
});

describe("categories and products", () => {
  it("rejects negative and absurd prices", async () => {
    const c = await category();
    await expect(product(c.id, "A", -1)).rejects.toThrow();
    await expect(product(c.id, "B", 1_000_001)).rejects.toThrow();
  });
  it("rejects duplicate category names case-insensitively", async () => {
    await category("Shakes");
    await expect(category("shakes")).rejects.toThrow();
  });
  it("allows re-creating a name after soft delete", async () => {
    const c = await category("Shakes");
    await db.category.update({ where: { id: c.id }, data: { deletedAt: new Date() } });
    await expect(category("Shakes")).resolves.toBeTruthy();
  });
  it("rejects duplicate product names within a category, allows across categories", async () => {
    const a = await category("A");
    const b = await category("B");
    await product(a.id, "Mango");
    await expect(product(a.id, "mango")).rejects.toThrow();
    await expect(product(b.id, "Mango")).resolves.toBeTruthy();
  });
  it("rejects empty/whitespace names", async () => {
    await expect(category("   ")).rejects.toThrow();
  });
  it("restricts hard-deleting a category that has products", async () => {
    const c = await category();
    await product(c.id);
    await expect(db.category.delete({ where: { id: c.id } })).rejects.toThrow();
  });
});

describe("token counter", () => {
  const next = (d: Date) =>
    db.$queryRaw<{ last_number: number }[]>`
      INSERT INTO order_counters (business_date, last_number) VALUES (${d}::date, 1)
      ON CONFLICT (business_date) DO UPDATE SET last_number = order_counters.last_number + 1
      RETURNING last_number`;

  it("increments per day and restarts on a new day", async () => {
    expect((await next(day))[0].last_number).toBe(1);
    expect((await next(day))[0].last_number).toBe(2);
    expect((await next(nextDay))[0].last_number).toBe(1);
  });
  it("hands out unique numbers under parallel load", async () => {
    const results = await Promise.all(Array.from({ length: 40 }, () => next(day)));
    const nums = results.map((r) => r[0].last_number).sort((a, b) => a - b);
    expect(nums).toEqual(Array.from({ length: 40 }, (_, i) => i + 1));
  });
});
