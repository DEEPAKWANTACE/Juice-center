import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { OrderStatus } from "@prisma/client";

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/navigation", () => ({ redirect: () => { throw new Error("redirect"); } }));

import { GET as dashboardRoute } from "@/app/api/admin/dashboard/route";
import { GET as listRoute } from "@/app/api/admin/orders/route";
import { GET as historyRoute } from "@/app/api/admin/orders/history/route";
import { GET as detailRoute } from "@/app/api/admin/orders/[id]/route";
import { getDashboard } from "@/lib/server/services/admin-orders";
import { isValidDateString } from "@/lib/shared/business-date";
import { adminCookie, idCtx } from "../helpers/auth";
import { jsonRequest } from "../helpers/http";
import { resetDb, testDb } from "../helpers/db";

const db = testDb();
const ctx = {} as never;
let cookie: string;
let n = 0;

beforeEach(async () => {
  await resetDb(db);
  cookie = await adminCookie(db);
});
afterAll(() => db.$disconnect());

const TODAY = "2026-11-30";
const day = (s: string) => new Date(`${s}T00:00:00Z`);
async function mk(status: OrderStatus, total: number, date = TODAY, over: Record<string, unknown> = {}) {
  n++;
  return db.order.create({
    data: {
      publicId: `pub-${n}`.padEnd(22, "x"), businessDate: day(date), orderNumber: n, status, totalPaise: total,
      idempotencyKey: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
      items: { create: [{ productName: "Mango", unitPricePaise: total, quantity: 1, subtotalPaise: total, position: 0 }] },
      ...over,
    },
  });
}
const get = (route: typeof listRoute, path: string, c: string | null = cookie) =>
  route(jsonRequest(path, { method: "GET", cookie: c ?? undefined }), ctx);
const json = async (r: Response) => (await r.json());
const NOON_IST = new Date("2026-11-30T06:30:00Z");

describe("getDashboard", () => {
  it("counts today's orders by status and sums non-cancelled sales", async () => {
    await mk("PENDING", 10000); await mk("PENDING", 5000); await mk("ACCEPTED", 7000);
    await mk("PREPARING", 8000); await mk("READY", 9000); await mk("COMPLETED", 20000); await mk("CANCELLED", 99999);
    const d = await getDashboard(NOON_IST);
    expect(d.counts).toEqual({ pending: 2, accepted: 1, preparing: 1, ready: 1, completed: 1, cancelled: 1, total: 7 });
    expect(d.salesPaise).toBe(10000 + 5000 + 7000 + 8000 + 9000 + 20000);
    expect(d.date).toBe(TODAY);
  });
  it("ignores other days and is all zeros when empty", async () => {
    expect((await getDashboard(NOON_IST)).counts.total).toBe(0);
    await mk("COMPLETED", 5000, "2026-11-29");
    const d = await getDashboard(NOON_IST);
    expect(d.counts.total).toBe(0);
    expect(d.salesPaise).toBe(0);
  });
  it("uses the shop-local day: 00:30 IST on Dec 1 is a new day", async () => {
    await mk("COMPLETED", 5000, TODAY);
    expect((await getDashboard(new Date("2026-11-30T19:00:00Z"))).counts.total).toBe(0);
    expect((await getDashboard(new Date("2026-11-30T18:00:00Z"))).counts.total).toBe(1);
  });
});

describe("GET /api/admin/dashboard", () => {
  it("returns counts plus active orders from ANY day, oldest first, never completed/cancelled", async () => {
    const old = await mk("PENDING", 1000, "2026-11-20", { createdAt: new Date("2026-11-20T05:00:00Z") });
    const fresh = await mk("READY", 2000, TODAY, { createdAt: new Date("2026-11-30T05:00:00Z") });
    await mk("COMPLETED", 3000); await mk("CANCELLED", 4000);
    const res = await get(dashboardRoute, "/api/admin/dashboard");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const { data } = await json(res);
    expect(data.activeOrders.map((o: { id: string }) => o.id)).toEqual([old.id, fresh.id]);
    expect(data.activeOrders[0].items[0].name).toBe("Mango");
  });
});

describe("GET /api/admin/orders", () => {
  it("filters by status list, date and since; newest first", async () => {
    await mk("PENDING", 1000, TODAY, { createdAt: new Date("2026-11-30T05:00:00Z") });
    await mk("READY", 1000, TODAY, { createdAt: new Date("2026-11-30T06:00:00Z") });
    await mk("COMPLETED", 1000, "2026-11-29");
    const all = await json(await get(listRoute, "/api/admin/orders"));
    expect(all.data.total).toBe(3);
    const two = await json(await get(listRoute, "/api/admin/orders?status=pending,READY&date=2026-11-30"));
    expect(two.data.orders.map((o: { status: string }) => o.status)).toEqual(["READY", "PENDING"]);
    const yday = await json(await get(listRoute, "/api/admin/orders?date=2026-11-29"));
    expect(yday.data.total).toBe(1);
    await db.order.updateMany({ data: { updatedAt: new Date("2026-11-29T00:00:00Z") } }); // everything old...
    await db.order.updateMany({ where: { status: "READY" }, data: { updatedAt: new Date("2026-12-01T00:00:00Z") } }); // ...except one
    const since = await json(await get(listRoute, `/api/admin/orders?since=${encodeURIComponent("2026-11-30T12:00:00Z")}`));
    expect(since.data.orders.map((o: { status: string }) => o.status)).toEqual(["READY"]);
  });
  it("paginates", async () => {
    for (let i = 0; i < 5; i++) await mk("PENDING", 1000, TODAY, { createdAt: new Date(`2026-11-30T0${i}:00:00Z`) });
    const p1 = (await json(await get(listRoute, "/api/admin/orders?pageSize=2&page=1"))).data;
    const p3 = (await json(await get(listRoute, "/api/admin/orders?pageSize=2&page=3"))).data;
    expect([p1.orders.length, p1.total, p3.orders.length]).toEqual([2, 5, 1]);
    expect((await json(await get(listRoute, "/api/admin/orders?pageSize=2&page=9"))).data.orders).toEqual([]);
  });
  it("never exposes the idempotency key", async () => {
    await mk("PENDING", 1000);
    expect(JSON.stringify(await json(await get(listRoute, "/api/admin/orders")))).not.toMatch(/idempotency/i);
  });
  it.each([
    "status=bogus", "status=", "status=PENDING,,x", "date=2026-02-31", "date=30-11-2026", "date=2026-13-01",
    "page=0", "page=-1", "page=abc", "pageSize=51", "pageSize=0", "since=yesterday",
  ])("400 for ?%s", async (qs) => {
    const res = await get(listRoute, `/api/admin/orders?${qs}`);
    expect(res.status).toBe(400);
  });
  it("treats SQL-ish input as a plain validation failure", async () => {
    expect((await get(listRoute, `/api/admin/orders?status=${encodeURIComponent("PENDING'; DROP TABLE orders;--")}`)).status).toBe(400);
    expect(await db.order.count()).toBe(0);
  });
});

describe("GET /api/admin/orders/history", () => {
  it("filters a date range inclusively and summarises (cancelled excluded from the summary)", async () => {
    await mk("COMPLETED", 10000, "2026-11-28"); await mk("COMPLETED", 20000, "2026-11-29");
    await mk("CANCELLED", 50000, "2026-11-29"); await mk("COMPLETED", 40000, "2026-11-30");
    const r = (await json(await get(historyRoute, "/api/admin/orders/history?from=2026-11-29&to=2026-11-30"))).data;
    expect(r.total).toBe(3); // list shows cancelled too
    expect(r.summary).toEqual({ count: 2, salesPaise: 60000 });
    const c = (await json(await get(historyRoute, "/api/admin/orders/history?status=cancelled"))).data;
    expect(c.total).toBe(1);
    expect(c.summary).toEqual({ count: 0, salesPaise: 0 });
  });
  it("supports open-ended ranges", async () => {
    await mk("COMPLETED", 1000, "2026-11-01"); await mk("COMPLETED", 1000, "2026-11-30");
    expect((await json(await get(historyRoute, "/api/admin/orders/history?from=2026-11-15"))).data.total).toBe(1);
    expect((await json(await get(historyRoute, "/api/admin/orders/history?to=2026-11-15"))).data.total).toBe(1);
  });
  it("400 when from is after to or dates are invalid", async () => {
    expect((await get(historyRoute, "/api/admin/orders/history?from=2026-11-30&to=2026-11-01")).status).toBe(400);
    expect((await get(historyRoute, "/api/admin/orders/history?from=nope")).status).toBe(400);
  });
});

describe("GET /api/admin/orders/[id]", () => {
  const detail = (id: string, c: string | null = cookie) =>
    detailRoute(jsonRequest(`/api/admin/orders/${id}`, { method: "GET", cookie: c ?? undefined }), idCtx(id));
  it("returns full details incl. snapshot prices and timestamps", async () => {
    const o = await mk("ACCEPTED", 8000, TODAY, { acceptedAt: new Date("2026-11-30T05:05:00Z"), note: "less sugar" });
    const { data } = await json(await detail(o.id));
    expect(data).toMatchObject({ orderNumber: o.orderNumber, status: "ACCEPTED", note: "less sugar", acceptedAt: "2026-11-30T05:05:00.000Z" });
    expect(data.items[0]).toEqual({ name: "Mango", unitPricePaise: 8000, quantity: 1, subtotalPaise: 8000 });
  });
  it("404 for unknown or malformed ids", async () => {
    expect((await detail("6f1d1f0e-8c1a-4b57-9c2b-3a4d5e6f7a8b")).status).toBe(404);
    expect((await detail("not-a-uuid")).status).toBe(404);
    expect((await detail("1 OR 1=1")).status).toBe(404);
  });
});

describe("authorization", () => {
  it("every admin order endpoint is 401 without a session", async () => {
    const o = await mk("PENDING", 1000);
    expect((await get(dashboardRoute, "/api/admin/dashboard", null)).status).toBe(401);
    expect((await get(listRoute, "/api/admin/orders", null)).status).toBe(401);
    expect((await get(historyRoute, "/api/admin/orders/history", null)).status).toBe(401);
    expect((await detailRoute(jsonRequest(`/api/admin/orders/${o.id}`, { method: "GET" }), idCtx(o.id))).status).toBe(401);
  });
});

describe("isValidDateString", () => {
  it.each([["2026-11-30", true], ["2024-02-29", true], ["2026-02-29", false], ["2026-04-31", false], ["2026-1-1", false], ["", false], ["2026-11-30T00:00", false]])(
    "%j -> %s", (s, ok) => expect(isValidDateString(s)).toBe(ok));
});
