import { afterAll, beforeEach, describe, expect, it } from "vitest";

// Outside the Next runtime there is no incremental cache; make the wrapper a passthrough

import { getMenu, loadMenu } from "@/lib/server/services/menu";
import { revalidateMenu } from "@/lib/server/menu-cache";
import { GET as menuRoute } from "@/app/api/menu/route";
import { resetDb, testDb } from "../helpers/db";

const db = testDb();
beforeEach(async () => { await resetDb(db); revalidateMenu(); });
afterAll(() => db.$disconnect());

const cat = (name: string, extra = {}) => db.category.create({ data: { name, ...extra } });
const prod = (categoryId: string, name: string, extra = {}) =>
  db.product.create({ data: { categoryId, name, pricePaise: 5000, ...extra } });

describe("loadMenu", () => {
  it("returns defaults and no categories for an empty database", async () => {
    expect(await loadMenu()).toEqual({ shop: { name: "Our Menu", acceptingOrders: true }, categories: [] });
  });

  it("applies the visibility rules", async () => {
    const juice = await cat("Juice", { sortOrder: 1 });
    const shakes = await cat("Shakes", { sortOrder: 0 });
    const hidden = await cat("Hidden", { isActive: false });
    const gone = await cat("Gone", { deletedAt: new Date() });
    const empty = await cat("Empty");
    await prod(juice.id, "Mango", { sortOrder: 1 });
    await prod(juice.id, "Orange", { sortOrder: 0 });
    await prod(juice.id, "Deleted", { deletedAt: new Date() });
    await prod(shakes.id, "Chocolate", { isAvailable: false });
    await prod(hidden.id, "Secret");
    await prod(gone.id, "Ghost");
    void empty;

    const { categories } = await loadMenu();
    expect(categories.map((c) => c.name)).toEqual(["Shakes", "Juice"]); // sortOrder, no hidden/deleted/empty
    expect(categories[1].products.map((p) => p.name)).toEqual(["Orange", "Mango"]);
    expect(categories[0].products[0]).toMatchObject({ name: "Chocolate", isAvailable: false }); // sold out is still shown
  });

  it("exposes only customer-safe fields", async () => {
    const c = await cat("Juice");
    await prod(c.id, "Mango", { imagePath: "6f1d1f0e-8c1a-4b57-9c2b-3a4d5e6f7a8b.webp", description: "Sweet" });
    const { categories } = await loadMenu();
    expect(Object.keys(categories[0])).toEqual(["id", "name", "products"]);
    expect(Object.keys(categories[0].products[0]).sort()).toEqual(
      ["description", "id", "imageUrl", "isAvailable", "name", "pricePaise"],
    );
    expect(categories[0].products[0].imageUrl).toBe("/api/images/6f1d1f0e-8c1a-4b57-9c2b-3a4d5e6f7a8b.webp");
  });

  it("reflects price and availability changes", async () => {
    const c = await cat("Juice");
    const p = await prod(c.id, "Mango");
    await db.product.update({ where: { id: p.id }, data: { pricePaise: 9000, isAvailable: false } });
    expect((await loadMenu()).categories[0].products[0]).toMatchObject({ pricePaise: 9000, isAvailable: false });
  });

  it("reads shop name and the accepting-orders switch from settings", async () => {
    await db.setting.createMany({ data: [
      { key: "shop_name", value: "Fresh Sip" },
      { key: "accepting_orders", value: false },
    ] });
    expect((await loadMenu()).shop).toEqual({ name: "Fresh Sip", acceptingOrders: false });
  });

  it("falls back to defaults for malformed settings", async () => {
    await db.setting.createMany({ data: [
      { key: "shop_name", value: 42 },
      { key: "accepting_orders", value: "yes" },
    ] });
    expect((await loadMenu()).shop).toEqual({ name: "Our Menu", acceptingOrders: true });
  });
});

describe("GET /api/menu (public)", () => {
  it("needs no auth and is cacheable", async () => {
    const c = await cat("Juice");
    await prod(c.id, "Mango");
    const res = await menuRoute(new Request("http://localhost:3300/api/menu"), {} as never);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("s-maxage=30");
    const body = await res.json();
    expect(body.data.categories[0].products[0].name).toBe("Mango");
    expect(JSON.stringify(body)).not.toMatch(/deletedAt|sortOrder|imagePath|password/);
  });
});

describe("getMenu (in-memory cache)", () => {
  it("serves a cached copy until the menu is revalidated, then reads fresh data", async () => {
    const c = await cat("Juice");
    const p = await prod(c.id, "Mango", { pricePaise: 8000 });
    expect((await getMenu()).categories[0].products[0].pricePaise).toBe(8000);

    await db.product.update({ where: { id: p.id }, data: { pricePaise: 9500 } });
    expect((await getMenu()).categories[0].products[0].pricePaise).toBe(8000); // cached, as designed

    revalidateMenu(); // what every admin route does after a change
    expect((await getMenu()).categories[0].products[0].pricePaise).toBe(9500);
  });
});
