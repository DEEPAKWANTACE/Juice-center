import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/navigation", () => ({ redirect: () => { throw new Error("redirect"); } }));

import { POST as orderRoute } from "@/app/api/orders/route";
import { POST as loginRoute } from "@/app/api/admin/login/route";
import { GET as catchAll, POST as catchAllPost } from "@/app/api/[...path]/route";
import { GET as menuRoute } from "@/app/api/menu/route";
import { readJsonBody } from "@/lib/server/body";
import { apiHandler, errorResponse, parseJson } from "@/lib/server/errors";
import { logError, redact } from "@/lib/server/log";
import { clientIp, resetAllLimits } from "@/lib/server/rate-limit";
import { revalidateMenu } from "@/lib/server/menu-cache";
import { db } from "@/lib/server/db";
import { jsonRequest, ORIGIN } from "../helpers/http";
import { resetDb, testDb } from "../helpers/db";

const tdb = testDb();
const ctx = {} as never;
beforeEach(async () => { await resetDb(tdb); resetAllLimits(); revalidateMenu(); });
afterEach(() => vi.restoreAllMocks());
afterAll(() => tdb.$disconnect());

/** A body that streams `bytes` of data in chunks, with NO content-length header (chunked upload). */
function streamed(bytes: number, path = "/api/orders", extra: Record<string, string> = {}) {
  const chunk = new Uint8Array(1024).fill(0x61);
  let sent = 0;
  const stream = new ReadableStream<Uint8Array>({
    pull(c) { if (sent >= bytes) return c.close(); sent += chunk.length; c.enqueue(chunk); },
  });
  return new Request(`${ORIGIN}${path}`, { method: "POST", body: stream, duplex: "half", headers: { "content-type": "application/json", origin: ORIGIN, ...extra } } as RequestInit);
}

describe("request body size limits", () => {
  it("rejects an oversized chunked body (no Content-Length) without buffering it all", async () => {
    const res = await orderRoute(streamed(5 * 1024 * 1024), ctx);
    expect(res.status).toBe(413);
    expect((await res.json()).error.code).toBe("PAYLOAD_TOO_LARGE");
  });
  it("applies a tighter cap to login", async () => {
    expect((await loginRoute(streamed(20 * 1024, "/api/admin/login"), ctx)).status).toBe(413);
  });
  it("still accepts a normal small body", async () => {
    await expect(readJsonBody(new Request(`${ORIGIN}/x`, { method: "POST", body: '{"a":1}' }))).resolves.toEqual({ a: 1 });
  });
  it("rejects declared-too-large before reading", async () => {
    const req = new Request(`${ORIGIN}/x`, { method: "POST", body: "{}", headers: { "content-length": "999999" } });
    await expect(readJsonBody(req, 1000)).rejects.toMatchObject({ code: "PAYLOAD_TOO_LARGE" });
  });
  it.each(["", "   ", "{bad", "[1,2", "undefined"])("rejects non-JSON body %j as a 400", async (body) => {
    await expect(readJsonBody(new Request(`${ORIGIN}/x`, { method: "POST", body }))).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
  });
  it("rejects a missing body", async () => {
    await expect(readJsonBody(new Request(`${ORIGIN}/x`, { method: "POST" }))).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
  });
});

describe("clientIp (spoof-resistant)", () => {
  const req = (xff?: string) => new Request(ORIGIN, { headers: xff ? { "x-forwarded-for": xff } : {} });
  it("trusts only the entry appended by our own proxy, not what the client put first", () => {
    // attacker sends "X-Forwarded-For: 1.1.1.1"; our proxy appends the real peer 203.0.113.7
    expect(clientIp(req("1.1.1.1, 203.0.113.7"), 1)).toBe("203.0.113.7");
    expect(clientIp(req("6.6.6.6, 7.7.7.7, 203.0.113.7"), 1)).toBe("203.0.113.7");
  });
  it("counts hops from the right for multi-proxy setups", () => {
    expect(clientIp(req("9.9.9.9, 203.0.113.7, 10.0.0.2"), 2)).toBe("203.0.113.7");
  });
  it("a spoofed header cannot rotate the rate-limit identity", () => {
    const ids = new Set(["a", "b", "c", "d"].map((x) => clientIp(req(`${x}.spoof, 203.0.113.7`), 1)));
    expect(ids.size).toBe(1);
  });
  it("falls back safely for missing, malformed or too-short headers", () => {
    expect(clientIp(req(), 1)).toBe("unknown");
    expect(clientIp(req("not an ip!"), 1)).toBe("unknown");
    expect(clientIp(req("<script>"), 1)).toBe("unknown");
    expect(clientIp(req("203.0.113.7"), 2)).toBe("203.0.113.7");
  });
  it("supports IPv6", () => expect(clientIp(req("2001:db8::1"), 1)).toBe("2001:db8::1"));
  it("hops=0 ignores forwarding headers entirely", () => expect(clientIp(req("1.2.3.4"), 0)).toBe("direct"));
});

describe("error responses never leak internals", () => {
  const quiet = () => vi.spyOn(console, "error").mockImplementation(() => undefined);

  it("an unexpected error becomes a generic 500 with a reference id", async () => {
    const spy = quiet();
    const secret = new Error("connect ECONNREFUSED postgresql://shop:hunter2@db.internal:5432/prod");
    const res = await apiHandler(async () => { throw secret; })(jsonRequest("/x", { method: "GET" }), ctx);
    const text = await res.text();
    expect(res.status).toBe(500);
    expect(text).not.toMatch(/hunter2|postgres|ECONNREFUSED|db\.internal|stack|at /i);
    const body = JSON.parse(text);
    expect(body.error.code).toBe("INTERNAL");
    expect(body.error.requestId).toMatch(/^[0-9a-f]{8}$/);
    expect(res.headers.get("x-request-id")).toBe(body.error.requestId);
    // the server log has the details, with credentials redacted, and the same reference id
    const logged = String(spy.mock.calls[0][0]);
    expect(logged).toContain(body.error.requestId);
    expect(logged).toContain("ECONNREFUSED");
    expect(logged).not.toContain("hunter2");
  });

  it("a real database outage during ordering yields a clean 500 and creates nothing", async () => {
    quiet();
    const c = await tdb.category.create({ data: { name: "Juice" } });
    const p = await tdb.product.create({ data: { categoryId: c.id, name: "Mango", pricePaise: 8000 } });
    vi.spyOn(db, "$transaction").mockRejectedValue(new Error("Can't reach database server at `db.internal:5432`"));
    const res = await orderRoute(jsonRequest("/api/orders", { body: { idempotencyKey: crypto.randomUUID(), items: [{ productId: p.id, quantity: 1 }] } }), ctx);
    expect(res.status).toBe(500);
    expect(await res.text()).not.toMatch(/db\.internal|reach database/i);
    vi.restoreAllMocks();
    expect(await tdb.order.count()).toBe(0);
  });

  it("the public menu degrades to a clean 500 (not a stack trace) when the database is down", async () => {
    quiet();
    vi.spyOn(db.setting, "findMany").mockRejectedValue(new Error("boom"));
    const res = await menuRoute(jsonRequest("/api/menu", { method: "GET" }), ctx);
    expect(res.status).toBe(500);
    expect((await res.json()).error.code).toBe("INTERNAL");
  });

  it("validation errors say what is wrong and where", async () => {
    const schema = z.strictObject({ items: z.array(z.strictObject({ quantity: z.number().max(20, "Max 20 of one item") })) });
    const err = await parseJson(jsonRequest("/x", { body: { items: [{ quantity: 99 }] } }), schema).catch((e) => e);
    const res = errorResponse(err);
    const body = await res.json();
    expect(res.status).toBe(400);
    expect(body.error.message).toBe("items.0.quantity: Max 20 of one item");
    expect(body.error.fields["items.0.quantity"]).toBe("Max 20 of one item");
  });
});

describe("log redaction", () => {
  it("masks credentials in connection strings", () => {
    expect(redact("failed postgresql://user:p%40ss@host:5432/db and mongodb+srv://a:b@c")).toBe("failed postgresql://***@host:5432/db and mongodb+srv://***@c");
  });
  it("masks configured secrets if they ever appear in a message", () => {
    const secret = process.env.AUTH_SECRET!;
    expect(redact(`token ${secret} leaked`)).toBe("token *** leaked");
  });
  it("logs one JSON line with name, message and a trimmed stack, never the full object", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    logError(new TypeError("bad\nthing"), { requestId: "abc12345" });
    const line = String(spy.mock.calls[0][0]);
    expect(line.includes("\n")).toBe(false);
    expect(JSON.parse(line)).toMatchObject({ level: "error", name: "TypeError", message: "bad thing", requestId: "abc12345" });
  });
  it("handles non-Error throws", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    logError("plain string");
    expect(JSON.parse(String(spy.mock.calls[0][0])).message).toBe("plain string");
  });
});

describe("unknown API paths", () => {
  it("return a JSON 404, not an HTML page", async () => {
    for (const handler of [catchAll, catchAllPost]) {
      const res = handler(jsonRequest("/api/nope", { method: "GET" }));
      expect(res.status).toBe(404);
      expect(res.headers.get("content-type")).toContain("application/json");
      expect((await res.json()).error.code).toBe("NOT_FOUND");
    }
  });
});
