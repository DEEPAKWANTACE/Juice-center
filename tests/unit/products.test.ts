import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { rm } from "node:fs/promises";
import sharp from "sharp";

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/navigation", () => ({ redirect: () => { throw new Error("redirect"); } }));
const revalidate = vi.fn();
vi.mock("@/lib/server/menu-cache", () => ({ revalidateMenu: () => revalidate() }));

import { GET as listRoute, POST as createRoute } from "@/app/api/admin/products/route";
import { PATCH as patchRoute, DELETE as deleteRoute } from "@/app/api/admin/products/[id]/route";
import { PATCH as availRoute } from "@/app/api/admin/products/[id]/availability/route";
import { POST as uploadRoute } from "@/app/api/admin/upload/route";
import { GET as imageRoute } from "@/app/api/images/[name]/route";
import { imageExists } from "@/lib/server/storage";
import { adminCookie, idCtx } from "../helpers/auth";
import { ORIGIN, jsonRequest } from "../helpers/http";
import { resetDb, testDb } from "../helpers/db";

const db = testDb();
const ctx = {} as never;
let cookie: string;
let catId: string;

beforeEach(async () => {
  await resetDb(db);
  revalidate.mockClear();
  cookie = await adminCookie(db);
  catId = (await db.category.create({ data: { name: "Juice" } })).id;
});
afterAll(async () => {
  await db.$disconnect();
  await rm(process.env.UPLOAD_DIR!, { recursive: true, force: true });
});

const valid = (over: Record<string, unknown> = {}) => ({ categoryId: catId, name: "Mango Juice", pricePaise: 8000, ...over });
const create = (body: unknown, c: string | null = cookie) =>
  createRoute(jsonRequest("/api/admin/products", { body, cookie: c ?? undefined }), ctx);
const patch = (id: string, body: unknown, c: string | null = cookie) =>
  patchRoute(jsonRequest(`/api/admin/products/${id}`, { method: "PATCH", body, cookie: c ?? undefined }), idCtx(id));
const avail = (id: string, body: unknown) =>
  availRoute(jsonRequest(`/api/admin/products/${id}/availability`, { method: "PATCH", body, cookie }), idCtx(id));
const del = (id: string) => deleteRoute(jsonRequest(`/api/admin/products/${id}`, { method: "DELETE", cookie }), idCtx(id));
const mk = async (over = {}) => (await (await create(valid(over))).json()).data;

function upload(data: Buffer | string, filename = "x.jpg", type = "image/jpeg", c: string | null = cookie) {
  const form = new FormData();
  form.append("file", new File([typeof data === "string" ? data : new Uint8Array(data)], filename, { type }));
  const headers: Record<string, string> = { origin: ORIGIN };
  if (c) headers.cookie = c;
  return uploadRoute(new Request(`${ORIGIN}/api/admin/upload`, { method: "POST", body: form, headers }), ctx);
}
const png = (w = 40, h = 40) => sharp({ create: { width: w, height: h, channels: 3, background: "#f80" } }).png().toBuffer();
const jpeg = (w = 40, h = 40) => sharp({ create: { width: w, height: h, channels: 3, background: "#08f" } }).jpeg().toBuffer();
const webp = () => sharp({ create: { width: 40, height: 40, channels: 3, background: "#0f8" } }).webp().toBuffer();

describe("access control", () => {
  it("401 without session on every products endpoint + upload", async () => {
    const id = "6f1d1f0e-8c1a-4b57-9c2b-3a4d5e6f7a8b";
    expect((await listRoute(jsonRequest("/api/admin/products", { method: "GET" }), ctx)).status).toBe(401);
    expect((await create(valid(), null)).status).toBe(401);
    expect((await patch(id, { name: "x" }, null)).status).toBe(401);
    expect((await availRoute(jsonRequest("/x", { method: "PATCH", body: { isAvailable: true } }), idCtx(id))).status).toBe(401);
    expect((await deleteRoute(jsonRequest("/x", { method: "DELETE" }), idCtx(id))).status).toBe(401);
    expect((await upload(await png(), "a.png", "image/png", null)).status).toBe(401);
  });
});

describe("create / validate", () => {
  it("creates a product", async () => {
    const res = await create(valid({ description: "  Fresh  " }));
    expect(res.status).toBe(201);
    expect((await res.json()).data).toMatchObject({ name: "Mango Juice", pricePaise: 8000, description: "Fresh", isAvailable: true, categoryName: "Juice" });
    expect(revalidate).toHaveBeenCalledOnce();
  });
  it.each([
    ["negative price", { pricePaise: -1 }], ["float price", { pricePaise: 80.5 }], ["too high", { pricePaise: 1_000_001 }],
    ["string price", { pricePaise: "80" }], ["empty name", { name: " " }], ["long name", { name: "x".repeat(61) }],
    ["unknown key", { isAdmin: true }], ["bad category", { categoryId: "nope" }], ["long description", { description: "x".repeat(201) }],
    ["traversal image", { imageId: "../../etc/passwd" }],
  ])("400 for %s", async (_n, over) => {
    expect((await create(valid(over))).status).toBe(400);
    expect(revalidate).not.toHaveBeenCalled();
  });
  it("400 for a nonexistent or deleted category", async () => {
    expect((await create(valid({ categoryId: "6f1d1f0e-8c1a-4b57-9c2b-3a4d5e6f7a8b" }))).status).toBe(400);
    await db.category.update({ where: { id: catId }, data: { deletedAt: new Date() } });
    expect((await create(valid())).status).toBe(400);
  });
  it("400 when imageId does not exist on disk", async () => {
    expect((await create(valid({ imageId: "6f1d1f0e-8c1a-4b57-9c2b-3a4d5e6f7a8b.webp" }))).status).toBe(400);
  });
  it("409 for a duplicate name in the same category only", async () => {
    await mk();
    expect((await create(valid({ name: "mango juice" }))).status).toBe(409);
    const other = (await db.category.create({ data: { name: "Shakes" } })).id;
    expect((await create(valid({ categoryId: other }))).status).toBe(201);
  });
  it("treats SQL/HTML in text as data", async () => {
    const res = await create(valid({ name: "'; DROP TABLE products;--", description: "<script>alert(1)</script>" }));
    expect(res.status).toBe(201);
    expect((await res.json()).data.description).toBe("<script>alert(1)</script>");
  });
});

describe("update / availability / delete", () => {
  it("edits fields and moves category", async () => {
    const p = await mk();
    const other = (await db.category.create({ data: { name: "Shakes" } })).id;
    const res = await patch(p.id, { name: "Mango Shake", pricePaise: 11000, categoryId: other, description: "" });
    expect((await res.json()).data).toMatchObject({ name: "Mango Shake", pricePaise: 11000, categoryName: "Shakes", description: null });
  });
  it("toggles availability and validates the body", async () => {
    const p = await mk();
    expect((await (await avail(p.id, { isAvailable: false })).json()).data.isAvailable).toBe(false);
    expect((await avail(p.id, { isAvailable: "no" })).status).toBe(400);
    expect((await avail(p.id, { isAvailable: true, name: "x" })).status).toBe(400);
  });
  it("404 for unknown / malformed / deleted ids", async () => {
    expect((await patch("6f1d1f0e-8c1a-4b57-9c2b-3a4d5e6f7a8b", { name: "x" })).status).toBe(404);
    expect((await patch("bad", { name: "x" })).status).toBe(404);
    const p = await mk();
    await del(p.id);
    expect((await patch(p.id, { name: "x" })).status).toBe(404);
    expect((await del(p.id)).status).toBe(404);
  });
  it("soft delete keeps old order snapshots intact", async () => {
    const p = await mk();
    const o = await db.order.create({ data: { publicId: "pp", businessDate: new Date("2026-11-30"), orderNumber: 1, totalPaise: 8000, idempotencyKey: crypto.randomUUID(),
      items: { create: { productId: p.id, productName: "Mango Juice", unitPricePaise: 8000, quantity: 1, subtotalPaise: 8000 } } } });
    expect((await del(p.id)).status).toBe(200);
    expect(await db.product.count()).toBe(1);
    expect((await db.orderItem.findFirstOrThrow({ where: { orderId: o.id } })).productName).toBe("Mango Juice");
    const list = await (await listRoute(jsonRequest("/api/admin/products", { method: "GET", cookie }), ctx)).json();
    expect(list.data).toHaveLength(0);
  });
  it("lists with search and category filter", async () => {
    await mk(); await mk({ name: "Orange Juice" });
    const get = async (qs: string) => (await (await listRoute(jsonRequest(`/api/admin/products${qs}`, { method: "GET", cookie }), ctx)).json());
    expect((await get("?q=orange")).data).toHaveLength(1);
    expect((await get(`?categoryId=${catId}`)).data).toHaveLength(2);
    expect((await listRoute(jsonRequest("/api/admin/products?categoryId=bad", { method: "GET", cookie }), ctx)).status).toBe(400);
  });
});

describe("image upload", () => {
  it.each([["png", png], ["jpeg", jpeg], ["webp", webp]])("accepts %s and stores a re-encoded webp", async (_n, make) => {
    const res = await upload(await make(), "photo.bin", "application/octet-stream");
    expect(res.status).toBe(201);
    const { imageId, url } = (await res.json()).data;
    expect(imageId).toMatch(/\.webp$/);
    expect(url).toBe(`/api/images/${imageId}`);
    const served = await imageRoute(new Request(`${ORIGIN}${url}`), { params: Promise.resolve({ name: imageId }) });
    expect(served.status).toBe(200);
    expect(served.headers.get("content-type")).toBe("image/webp");
    expect(served.headers.get("x-content-type-options")).toBe("nosniff");
    expect((await sharp(Buffer.from(await served.arrayBuffer())).metadata()).format).toBe("webp");
  });
  it("downsizes large images to max 800px", async () => {
    const { imageId } = (await (await upload(await jpeg(3000, 2000))).json()).data;
    const served = await imageRoute(new Request(ORIGIN), { params: Promise.resolve({ name: imageId }) });
    const meta = await sharp(Buffer.from(await served.arrayBuffer())).metadata();
    expect(Math.max(meta.width!, meta.height!)).toBe(800);
  });
  it("rejects scripts/HTML renamed to .jpg", async () => {
    expect((await upload("<?php system($_GET['c']); ?>", "shell.jpg")).status).toBe(415);
    expect((await upload("<html><script>alert(1)</script></html>", "x.png", "image/png")).status).toBe(415);
  });
  it("rejects SVG and GIF", async () => {
    expect((await upload('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', "a.svg", "image/svg+xml")).status).toBe(415);
    expect((await upload(Buffer.from("GIF89a" + "x".repeat(50)), "a.gif", "image/gif")).status).toBe(415);
  });
  it("rejects truncated/corrupt images with magic bytes", async () => {
    expect((await upload(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.from("garbage")]))).status).toBe(415);
  });
  it("rejects empty and oversized files", async () => {
    expect((await upload(Buffer.alloc(0))).status).toBe(400);
    const big = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(8 * 1024 * 1024 + 10)]);
    expect((await upload(big)).status).toBe(413);
  });
  it("rejects a pixel-bomb (decompression bomb)", async () => {
    const bomb = await sharp({ create: { width: 9000, height: 9000, channels: 3, background: "#000" } }).png({ compressionLevel: 9 }).toBuffer();
    expect(bomb.length).toBeLessThan(8 * 1024 * 1024);
    expect((await upload(bomb, "bomb.png", "image/png")).status).toBe(415);
  });
  it("400 when no file field or not multipart", async () => {
    const form = new FormData(); form.append("other", "x");
    const r1 = await uploadRoute(new Request(`${ORIGIN}/api/admin/upload`, { method: "POST", body: form, headers: { origin: ORIGIN, cookie } }), ctx);
    expect(r1.status).toBe(400);
    const r2 = await uploadRoute(jsonRequest("/api/admin/upload", { body: {}, cookie }), ctx);
    expect(r2.status).toBe(400);
  });
  it("403 for a cross-origin upload", async () => {
    const form = new FormData(); form.append("file", new File([new Uint8Array(await png())], "a.png"));
    const res = await uploadRoute(new Request(`${ORIGIN}/api/admin/upload`, { method: "POST", body: form, headers: { origin: "https://evil.test", cookie } }), ctx);
    expect(res.status).toBe(403);
  });
});

describe("images are served safely", () => {
  it.each(["../../.env", "..%2F..%2F.env", "x.webp", "etc-passwd", "6f1d1f0e-8c1a-4b57-9c2b-3a4d5e6f7a8b.php",
    "6f1d1f0e-8c1a-4b57-9c2b-3a4d5e6f7a8b.webp"])("404 for %s", async (name) => {
    const res = await imageRoute(new Request(ORIGIN), { params: Promise.resolve({ name }) });
    expect(res.status).toBe(404);
  });
});

describe("product image lifecycle", () => {
  it("attaches an image, then replacing it removes the old file", async () => {
    const a = (await (await upload(await png())).json()).data.imageId;
    const b = (await (await upload(await jpeg())).json()).data.imageId;
    const p = await mk({ imageId: a });
    expect(p.imageUrl).toBe(`/api/images/${a}`);
    await patch(p.id, { imageId: b });
    expect(await imageExists(a)).toBe(false);
    expect(await imageExists(b)).toBe(true);
    const cleared = await (await patch(p.id, { imageId: null })).json();
    expect(cleared.data.imageUrl).toBeNull();
    expect(await imageExists(b)).toBe(false);
  });
});
