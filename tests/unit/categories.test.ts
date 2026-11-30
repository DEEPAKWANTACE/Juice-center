import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/navigation", () => ({ redirect: () => { throw new Error("redirect"); } }));
const revalidate = vi.fn();
vi.mock("@/lib/server/menu-cache", () => ({ revalidateMenu: () => revalidate() }));

import { GET, POST } from "@/app/api/admin/categories/route";
import { PATCH, DELETE } from "@/app/api/admin/categories/[id]/route";
import { adminCookie, idCtx } from "../helpers/auth";
import { jsonRequest } from "../helpers/http";
import { resetDb, testDb } from "../helpers/db";

const db = testDb();
let cookie: string;
const ctx = {} as never;

beforeEach(async () => {
  await resetDb(db);
  revalidate.mockClear();
  cookie = await adminCookie(db);
});
afterAll(() => db.$disconnect());

const create = (body: unknown, c: string | null = cookie) =>
  POST(jsonRequest("/api/admin/categories", { body, cookie: c ?? undefined }), ctx);
const patch = (id: string, body: unknown, c: string | null = cookie) =>
  PATCH(jsonRequest(`/api/admin/categories/${id}`, { method: "PATCH", body, cookie: c ?? undefined }), idCtx(id));
const del = (id: string, c: string | null = cookie) =>
  DELETE(jsonRequest(`/api/admin/categories/${id}`, { method: "DELETE", cookie: c ?? undefined }), idCtx(id));
const list = async () => (await (await GET(jsonRequest("/api/admin/categories", { method: "GET", cookie }), ctx)).json()).data;

describe("access control", () => {
  it("every categories endpoint returns 401 without a session", async () => {
    const id = "6f1d1f0e-8c1a-4b57-9c2b-3a4d5e6f7a8b";
    expect((await GET(jsonRequest("/api/admin/categories", { method: "GET" }), ctx)).status).toBe(401);
    expect((await create({ name: "A" }, null)).status).toBe(401);
    expect((await patch(id, { name: "A" }, null)).status).toBe(401);
    expect((await del(id, null)).status).toBe(401);
  });
});

describe("create", () => {
  it("creates with trimmed name and appends to the end", async () => {
    const a = await (await create({ name: "  Juice  " })).json();
    const b = await (await create({ name: "Shakes" })).json();
    expect(a.data.name).toBe("Juice");
    expect(b.data.sortOrder).toBe(a.data.sortOrder + 1);
    expect(revalidate).toHaveBeenCalledTimes(2);
  });
  it.each([[{}], [{ name: "" }], [{ name: "   " }], [{ name: "x".repeat(41) }], [{ name: "A", extra: 1 }], [{ name: 5 }], [{ name: "A", sortOrder: -1 }]])(
    "rejects %j with 400 and does not revalidate",
    async (body) => {
      const res = await create(body);
      expect(res.status).toBe(400);
      expect(revalidate).not.toHaveBeenCalled();
    },
  );
  it("409 on duplicate name (case-insensitive)", async () => {
    await create({ name: "Juice" });
    const res = await create({ name: "juice" });
    expect(res.status).toBe(409);
    expect((await res.json()).error.fields.name).toBeTruthy();
  });
  it("stores markup as plain text (no sanitising surprises)", async () => {
    const res = await create({ name: "<b>x</b>" });
    expect((await res.json()).data.name).toBe("<b>x</b>");
  });
  it("handles SQL-looking input as data", async () => {
    expect((await create({ name: "'; DROP TABLE categories;--" })).status).toBe(201);
    expect(await list()).toHaveLength(1);
  });
});

describe("update", () => {
  it("renames, hides, and reorders", async () => {
    const { data } = await (await create({ name: "Juice" })).json();
    const res = await patch(data.id, { name: "Fresh Juice", isActive: false, sortOrder: 7 });
    expect(res.status).toBe(200);
    expect((await res.json()).data).toMatchObject({ name: "Fresh Juice", isActive: false, sortOrder: 7 });
  });
  it("rejects empty patch and unknown keys", async () => {
    const { data } = await (await create({ name: "Juice" })).json();
    expect((await patch(data.id, {})).status).toBe(400);
    expect((await patch(data.id, { id: "x" })).status).toBe(400);
  });
  it("404 for unknown, malformed or soft-deleted ids", async () => {
    expect((await patch("6f1d1f0e-8c1a-4b57-9c2b-3a4d5e6f7a8b", { name: "A" })).status).toBe(404);
    expect((await patch("not-a-uuid", { name: "A" })).status).toBe(404);
    const { data } = await (await create({ name: "Juice" })).json();
    await del(data.id);
    expect((await patch(data.id, { name: "Z" })).status).toBe(404);
  });
  it("409 when renaming onto an existing name", async () => {
    await create({ name: "A" });
    const { data } = await (await create({ name: "B" })).json();
    expect((await patch(data.id, { name: "a" })).status).toBe(409);
  });
});

describe("delete", () => {
  it("soft-deletes an empty category and frees the name", async () => {
    const { data } = await (await create({ name: "Juice" })).json();
    expect((await del(data.id)).status).toBe(200);
    expect(await list()).toHaveLength(0);
    expect(await db.category.count()).toBe(1); // row retained
    expect((await create({ name: "Juice" })).status).toBe(201);
  });
  it("409 CATEGORY_NOT_EMPTY while it has products; allowed after they are soft-deleted", async () => {
    const { data } = await (await create({ name: "Juice" })).json();
    const p = await db.product.create({ data: { categoryId: data.id, name: "Mango", pricePaise: 8000 } });
    const res = await del(data.id);
    expect(res.status).toBe(409);
    expect((await res.json()).error.code).toBe("CATEGORY_NOT_EMPTY");
    expect((await list())[0].productCount).toBe(1);
    await db.product.update({ where: { id: p.id }, data: { deletedAt: new Date() } });
    expect((await del(data.id)).status).toBe(200);
  });
  it("404 for unknown/already deleted", async () => {
    const { data } = await (await create({ name: "Juice" })).json();
    await del(data.id);
    expect((await del(data.id)).status).toBe(404);
  });
});

describe("list", () => {
  it("orders by sortOrder and excludes deleted", async () => {
    const a = (await (await create({ name: "A" })).json()).data;
    const b = (await (await create({ name: "B" })).json()).data;
    await create({ name: "C" });
    await patch(b.id, { sortOrder: 0 });
    await patch(a.id, { sortOrder: 5 });
    const c = (await list()).find((x: { name: string }) => x.name === "C");
    await del(c.id);
    expect((await list()).map((x: { name: string }) => x.name)).toEqual(["B", "A"]);
  });
});
