import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/navigation", () => ({ redirect: () => { throw new Error("redirect"); } }));
const revalidate = vi.fn();
vi.mock("@/lib/server/menu-cache", async (orig) => ({ ...(await orig<typeof import("@/lib/server/menu-cache")>()), revalidateMenu: () => revalidate() }));

import { GET, PATCH } from "@/app/api/admin/settings/route";
import { POST as placeOrder } from "@/app/api/orders/route";
import { loadMenu } from "@/lib/server/services/menu";
import { getDashboard } from "@/lib/server/services/admin-orders";
import { resetAllLimits } from "@/lib/server/rate-limit";
import { adminCookie } from "../helpers/auth";
import { jsonRequest } from "../helpers/http";
import { resetDb, testDb } from "../helpers/db";

const db = testDb();
let cookie: string;
const ctx = {} as never;

beforeEach(async () => { await resetDb(db); resetAllLimits(); revalidate.mockClear(); cookie = await adminCookie(db); });
afterAll(() => db.$disconnect());

const patch = (body: unknown, c: string | null = cookie) => PATCH(jsonRequest("/api/admin/settings", { method: "PATCH", body, cookie: c ?? undefined }), ctx);
const get = (c: string | null = cookie) => GET(jsonRequest("/api/admin/settings", { method: "GET", cookie: c ?? undefined }), ctx);

describe("settings API", () => {
  it("returns defaults when nothing is stored", async () => {
    expect((await (await get()).json()).data).toEqual({ shopName: "Our Menu", acceptingOrders: true });
  });
  it("updates only the fields provided and refreshes the public menu cache", async () => {
    expect((await (await patch({ shopName: "  Fresh Sip  " })).json()).data).toEqual({ shopName: "Fresh Sip", acceptingOrders: true });
    expect((await (await patch({ acceptingOrders: false })).json()).data).toEqual({ shopName: "Fresh Sip", acceptingOrders: false });
    expect(revalidate).toHaveBeenCalledTimes(2);
    expect((await (await patch({ shopName: "A", acceptingOrders: true })).json()).data).toEqual({ shopName: "A", acceptingOrders: true });
  });
  it.each([[{}], [{ shopName: "" }], [{ shopName: "   " }], [{ shopName: "x".repeat(41) }], [{ acceptingOrders: "no" }], [{ shopName: "A", currency: "USD" }], [{ shopName: 5 }]])(
    "400 for %j without revalidating", async (body) => {
      expect((await patch(body)).status).toBe(400);
      expect(revalidate).not.toHaveBeenCalled();
    });
  it("401 without a session (read and write)", async () => {
    expect((await get(null)).status).toBe(401);
    expect((await patch({ acceptingOrders: false }, null)).status).toBe(401);
    expect(await db.setting.count()).toBe(0);
  });
  it("403 for a foreign origin", async () => {
    const res = await PATCH(jsonRequest("/api/admin/settings", { method: "PATCH", body: { acceptingOrders: false }, cookie, origin: "https://evil.test" }), ctx);
    expect(res.status).toBe(403);
  });
  it("stores markup as plain text", async () => {
    expect((await (await patch({ shopName: "<img src=x onerror=alert(1)>" })).json()).data.shopName).toBe("<img src=x onerror=alert(1)>");
  });
});

describe("effects of the settings", () => {
  async function orderBody() {
    const c = await db.category.create({ data: { name: "Juice" } });
    const p = await db.product.create({ data: { categoryId: c.id, name: "Mango", pricePaise: 8000 } });
    return () => ({ idempotencyKey: crypto.randomUUID(), items: [{ productId: p.id, quantity: 1 }] });
  }
  it("pausing really stops orders, and resuming restores them", async () => {
    const body = await orderBody();
    const order = () => placeOrder(jsonRequest("/api/orders", { body: body() }), ctx);
    expect((await order()).status).toBe(201);
    await patch({ acceptingOrders: false });
    const paused = await order();
    expect(paused.status).toBe(422);
    expect((await paused.json()).error.code).toBe("ORDERS_PAUSED");
    await patch({ acceptingOrders: true });
    expect((await order()).status).toBe(201);
  });
  it("the public menu and the dashboard reflect the settings", async () => {
    await patch({ shopName: "Fresh Sip", acceptingOrders: false });
    expect((await loadMenu()).shop).toEqual({ name: "Fresh Sip", acceptingOrders: false });
    expect((await getDashboard()).acceptingOrders).toBe(false);
  });
});
