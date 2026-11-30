import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { SignJWT } from "jose";

// Route handlers import next/headers (pages only); stub it for node tests
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/navigation", () => ({ redirect: (u: string) => { throw new Error(`REDIRECT:${u}`); } }));

import { hashPassword } from "@/lib/server/auth/password";
import { SESSION_COOKIE, SESSION_TTL_SECONDS, signSession, verifySession } from "@/lib/server/auth/session";
import { requireAdminApi } from "@/lib/server/auth/guard";
import { resetAllLimits } from "@/lib/server/rate-limit";
import { apiHandler } from "@/lib/server/errors";
import { POST as login } from "@/app/api/admin/login/route";
import { POST as logout } from "@/app/api/admin/logout/route";
import { cookieFrom, jsonRequest } from "../helpers/http";
import { resetDb, testDb } from "../helpers/db";

const db = testDb();
const PASSWORD = "correct-horse-battery";
let userId: string;

beforeEach(async () => {
  await resetDb(db);
  resetAllLimits();
  const u = await db.user.create({
    data: { email: "staff@shop.test", name: "Staff", passwordHash: await hashPassword(PASSWORD) },
  });
  userId = u.id;
});
afterAll(() => db.$disconnect());

const ctx = {} as never;
const tryLogin = (body: unknown, extra = {}) => login(jsonRequest("/api/admin/login", { body, ...extra }), ctx);
const secret = new TextEncoder().encode("test-secret-test-secret-test-secret-1234");

describe("session tokens", () => {
  it("round-trips a user id", async () => {
    expect(await verifySession(await signSession(userId))).toBe(userId);
  });
  it("rejects tampered tokens", async () => {
    const t = await signSession(userId);
    expect(await verifySession(t.slice(0, -2) + (t.endsWith("AA") ? "BB" : "AA"))).toBeNull();
  });
  it("rejects expired tokens", async () => {
    const old = Date.now() - (SESSION_TTL_SECONDS + 60) * 1000;
    expect(await verifySession(await signSession(userId, old))).toBeNull();
  });
  it("rejects tokens signed with another secret", async () => {
    const t = await new SignJWT({}).setProtectedHeader({ alg: "HS256" }).setSubject(userId)
      .setExpirationTime("1h").sign(new TextEncoder().encode("another-secret-another-secret-123456"));
    expect(await verifySession(t)).toBeNull();
  });
  it("rejects alg:none tokens", async () => {
    const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
    const none = `${b64({ alg: "none", typ: "JWT" })}.${b64({ sub: userId, exp: 9999999999 })}.`;
    expect(await verifySession(none)).toBeNull();
  });
  it("rejects garbage and empty", async () => {
    expect(await verifySession("nope")).toBeNull();
    expect(await verifySession(undefined)).toBeNull();
  });
  it("rejects a different HMAC alg", async () => {
    const t = await new SignJWT({}).setProtectedHeader({ alg: "HS512" }).setSubject(userId)
      .setExpirationTime("1h").sign(secret);
    expect(await verifySession(t)).toBeNull();
  });
});

describe("POST /api/admin/login", () => {
  it("logs in with valid credentials and sets a hardened cookie", async () => {
    const res = await tryLogin({ email: "STAFF@shop.test ", password: PASSWORD });
    expect(res.status).toBe(200);
    const cookie = res.headers.get("set-cookie")!;
    expect(cookie).toContain(`${SESSION_COOKIE}=`);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);
    const body = await res.json();
    expect(body.data.user.email).toBe("staff@shop.test");
    expect(JSON.stringify(body)).not.toMatch(/hash|password/i);
    expect((await db.user.findUniqueOrThrow({ where: { id: userId } })).lastLoginAt).not.toBeNull();
  });
  it("returns the same generic 401 for wrong password and unknown email", async () => {
    const a = await tryLogin({ email: "staff@shop.test", password: "wrong" });
    const b = await tryLogin({ email: "nobody@shop.test", password: "wrong" });
    expect(a.status).toBe(401);
    expect(b.status).toBe(401);
    expect(await a.json()).toEqual(await b.json());
    expect(a.headers.get("set-cookie")).toBeNull();
  });
  it("rejects inactive users", async () => {
    await db.user.update({ where: { id: userId }, data: { isActive: false } });
    expect((await tryLogin({ email: "staff@shop.test", password: PASSWORD })).status).toBe(401);
  });
  it.each([
    [{}], [{ email: "x", password: "y" }], [{ email: "a@b.co" }], [{ email: "a@b.co", password: "x", admin: true }],
    [{ email: ["a@b.co"], password: "x" }], ["not json"],
  ])("rejects invalid body %j with 400", async (body) => {
    const res = await tryLogin(body);
    expect(res.status).toBe(400);
    expect((await res.json()).error.code).toBe("VALIDATION_ERROR");
  });
  it("blocks cross-origin and missing-origin requests", async () => {
    expect((await tryLogin({ email: "staff@shop.test", password: PASSWORD }, { origin: "https://evil.test" })).status).toBe(403);
    expect((await tryLogin({ email: "staff@shop.test", password: PASSWORD }, { origin: null })).status).toBe(403);
  });
  it("throttles after repeated failures, even with the right password afterwards", async () => {
    for (let i = 0; i < 5; i++) expect((await tryLogin({ email: "staff@shop.test", password: "bad" })).status).toBe(401);
    const blocked = await tryLogin({ email: "staff@shop.test", password: PASSWORD });
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThan(0);
  });
  it("a stranger failing from another IP cannot lock the owner out of their own account", async () => {
    for (let i = 0; i < 8; i++) await tryLogin({ email: "staff@shop.test", password: "bad" }, { ip: "6.6.6.6" });
    expect((await tryLogin({ email: "staff@shop.test", password: "bad" }, { ip: "6.6.6.6" })).status).toBe(429); // attacker is blocked
    expect((await tryLogin({ email: "staff@shop.test", password: PASSWORD }, { ip: "1.2.3.4" })).status).toBe(200); // owner is not
  });
  it("guessing spread across many IPs still hits a per-account ceiling", async () => {
    for (let i = 0; i < 40; i++) await tryLogin({ email: "staff@shop.test", password: "bad" }, { ip: `10.1.0.${i}` });
    expect((await tryLogin({ email: "staff@shop.test", password: PASSWORD }, { ip: "10.9.9.9" })).status).toBe(429);
  });
  it("a successful login resets the failure counter", async () => {
    for (let i = 0; i < 4; i++) await tryLogin({ email: "staff@shop.test", password: "bad" });
    expect((await tryLogin({ email: "staff@shop.test", password: PASSWORD })).status).toBe(200);
    for (let i = 0; i < 4; i++) expect((await tryLogin({ email: "staff@shop.test", password: "bad" })).status).toBe(401);
  });
  it("throttles one IP hammering many emails", async () => {
    let last = 0;
    for (let i = 0; i < 31; i++) last = (await tryLogin({ email: `u${i}@shop.test`, password: "x" }, { ip: "9.9.9.9" })).status;
    expect(last).toBe(429);
  });
});

describe("requireAdminApi", () => {
  const guarded = apiHandler(async (req) => {
    const u = await requireAdminApi(req);
    return Response.json({ data: u });
  });
  const call = (cookie?: string, method = "GET", origin?: string | null) =>
    guarded(jsonRequest("/api/admin/x", { method, cookie, origin }), ctx);

  it("401 without cookie", async () => expect((await call()).status).toBe(401));
  it("200 with a valid session", async () => {
    const cookie = `${SESSION_COOKIE}=${await signSession(userId)}`;
    const res = await call(cookie);
    expect(res.status).toBe(200);
    expect((await res.json()).data.id).toBe(userId);
  });
  it("401 for a tampered cookie", async () => {
    expect((await call(`${SESSION_COOKIE}=${await signSession(userId)}x`)).status).toBe(401);
  });
  it("401 when the user is deactivated or deleted after login", async () => {
    const cookie = `${SESSION_COOKIE}=${await signSession(userId)}`;
    await db.user.update({ where: { id: userId }, data: { isActive: false } });
    expect((await call(cookie)).status).toBe(401);
    await db.user.delete({ where: { id: userId } });
    expect((await call(cookie)).status).toBe(401);
  });
  it("403 for a mutating request from a foreign origin even with a valid cookie", async () => {
    const cookie = `${SESSION_COOKIE}=${await signSession(userId)}`;
    expect((await call(cookie, "PATCH", "https://evil.test")).status).toBe(403);
    expect((await call(cookie, "DELETE", null)).status).toBe(403);
    expect((await call(cookie, "PATCH")).status).toBe(200);
  });
});

describe("POST /api/admin/logout", () => {
  it("clears the cookie", async () => {
    const res = await logout(jsonRequest("/api/admin/logout"), ctx);
    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie")).toMatch(/Max-Age=0/);
  });
  it("login then cookieFrom yields a usable session", async () => {
    const cookie = cookieFrom(await tryLogin({ email: "staff@shop.test", password: PASSWORD }));
    expect(await verifySession(cookie.split("=")[1])).toBe(userId);
  });
});
