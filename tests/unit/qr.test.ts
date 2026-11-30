import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import jsQR from "jsqr";

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/navigation", () => ({ redirect: () => { throw new Error("redirect"); } }));

import { GET as listRoute, POST as createRoute } from "@/app/api/admin/qr/route";
import { GET as imageRoute } from "@/app/api/admin/qr/[code]/route";
import { qrTargetUrl } from "@/lib/server/services/qr";
import { slugify } from "@/lib/shared/schemas";
import { adminCookie } from "../helpers/auth";
import { jsonRequest } from "../helpers/http";
import { resetDb, testDb } from "../helpers/db";

const db = testDb();
let cookie: string;
const ctx = {} as never;
const BASE = "http://localhost:3300";

beforeEach(async () => { await resetDb(db); cookie = await adminCookie(db); });
afterAll(() => db.$disconnect());

const create = (body: unknown, c: string | null = cookie) => createRoute(jsonRequest("/api/admin/qr", { body, cookie: c ?? undefined }), ctx);
const img = (code: string, qs = "", c: string | null = cookie) =>
  imageRoute(jsonRequest(`/api/admin/qr/${code}${qs}`, { method: "GET", cookie: c ?? undefined }), { params: Promise.resolve({ code }) });

/** Reads a QR from image bytes the way a phone camera would. */
async function decode(bytes: Buffer): Promise<string | null> {
  const { data, info } = await sharp(bytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return jsQR(new Uint8ClampedArray(data), info.width, info.height)?.data ?? null;
}

describe("qrTargetUrl", () => {
  it("main is a clean /menu; locations carry their code", () => {
    expect(qrTargetUrl("main")).toBe(`${BASE}/menu`);
    expect(qrTargetUrl("table-1")).toBe(`${BASE}/menu?q=table-1`);
  });
});

describe("slugify", () => {
  it.each([["Table 1", "table-1"], ["  Outdoor / Patio!! ", "outdoor-patio"], ["Café Ünï", "cafe-uni"], ["A".repeat(60), "a".repeat(40)], ["!!!", ""], ["மேசை", ""]])(
    "%j -> %j", (input, out) => expect(slugify(input)).toBe(out));
});

describe("generated QR images decode to the real menu URL", () => {
  it("PNG for the main QR", async () => {
    const res = await img("main", "?format=png&size=512");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    const bytes = Buffer.from(await res.arrayBuffer());
    expect((await sharp(bytes).metadata()).width).toBe(512);
    expect(await decode(bytes)).toBe(`${BASE}/menu`);
  });
  it.each([128, 256, 1024, 2048])("PNG at %ipx is still scannable", async (size) => {
    const bytes = Buffer.from(await (await img("main", `?size=${size}`)).arrayBuffer());
    expect(await decode(bytes)).toBe(`${BASE}/menu`);
  });
  it("SVG scans too (rendered to pixels)", async () => {
    const res = await img("main", "?format=svg");
    expect(res.headers.get("content-type")).toContain("image/svg+xml");
    const svg = await res.text();
    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg).not.toMatch(/<script/i);
    const png = await sharp(Buffer.from(svg), { density: 600 }).resize(800).png().toBuffer();
    expect(await decode(png)).toBe(`${BASE}/menu`);
  });
  it("a location QR decodes to its tagged URL", async () => {
    await create({ label: "Table 1" });
    expect(await decode(Buffer.from(await (await img("table-1")).arrayBuffer()))).toBe(`${BASE}/menu?q=table-1`);
  });
  it("download=1 sets an attachment filename; otherwise it is inline", async () => {
    expect((await img("main", "?format=svg&download=1")).headers.get("content-disposition")).toBe('attachment; filename="menu-qr-main.svg"');
    expect((await img("main", "?download=1")).headers.get("content-disposition")).toBe('attachment; filename="menu-qr-main.png"');
    expect((await img("main")).headers.get("content-disposition")).toBeNull();
  });
  it("is served with nosniff and a locked-down CSP", async () => {
    const res = await img("main", "?format=svg");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("content-security-policy")).toContain("default-src 'none'");
  });
});

describe("image route validation", () => {
  it.each(["?format=gif", "?format=", "?size=64", "?size=4096", "?size=abc", "?size=-5", "?download=yes"])("400 for %s", async (qs) => {
    expect((await img("main", qs)).status).toBe(400);
  });
  it.each(["nope", "../etc/passwd", "UPPER", "a--b", "-x", "x".repeat(41), "%2e%2e"])("404 for code %j", async (code) => {
    expect((await img(code)).status).toBe(404);
  });
  it("401 without a session", async () => {
    expect((await img("main", "", null)).status).toBe(401);
  });
});

describe("GET/POST /api/admin/qr", () => {
  it("lists with the main QR first, creating it if the database was never seeded", async () => {
    await db.qrCode.create({ data: { code: "aaa", label: "Aaa" } });
    const { data } = await (await listRoute(jsonRequest("/api/admin/qr", { method: "GET", cookie }), ctx)).json();
    expect(data.map((q: { code: string }) => q.code)).toEqual(["main", "aaa"]);
    expect(data[0]).toMatchObject({ label: "Main menu", isActive: true, url: `${BASE}/menu` });
    expect(data[1].url).toBe(`${BASE}/menu?q=aaa`);
  });
  it("creates a location QR from a label", async () => {
    const res = await create({ label: "  Table 1 " });
    expect(res.status).toBe(201);
    expect((await res.json()).data).toEqual({ code: "table-1", label: "Table 1", isActive: true, url: `${BASE}/menu?q=table-1` });
  });
  it("accepts an explicit code", async () => {
    expect((await (await create({ label: "Outdoor patio", code: "patio" })).json()).data.code).toBe("patio");
  });
  it("409 for a duplicate code (incl. 'main')", async () => {
    await create({ label: "Table 1" });
    expect((await create({ label: "table 1" })).status).toBe(409);
    await db.qrCode.create({ data: { code: "main", label: "Main menu" } });
    expect((await create({ label: "Main" })).status).toBe(409);
  });
  it.each([[{}], [{ label: "" }], [{ label: "x".repeat(41) }], [{ label: "!!!" }], [{ label: "Ok", code: "Bad Code" }], [{ label: "Ok", extra: 1 }], [{ label: 5 }]])(
    "400 for %j", async (body) => expect((await create(body)).status).toBe(400));
  it("401 without a session", async () => {
    expect((await create({ label: "x" }, null)).status).toBe(401);
    expect((await listRoute(jsonRequest("/api/admin/qr", { method: "GET" }), ctx)).status).toBe(401);
  });
});
