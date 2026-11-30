import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ensureAdmin } from "@/lib/server/services/admin-user";
import { verifyPassword } from "@/lib/server/auth/password";
import { resetDb, testDb } from "../helpers/db";

const db = testDb();
beforeEach(() => resetDb(db));
afterAll(() => db.$disconnect());

describe("ensureAdmin", () => {
  it("creates an admin with a hashed password and a normalised email", async () => {
    expect(await ensureAdmin("  Owner@Shop.COM ", "correct horse battery")).toBe("created");
    const u = await db.user.findUniqueOrThrow({ where: { email: "owner@shop.com" } });
    expect(u.passwordHash).not.toContain("correct horse");
    expect(await verifyPassword("correct horse battery", u.passwordHash)).toBe(true);
    expect(u.isActive).toBe(true);
  });
  it("never modifies an existing account unless a reset is requested", async () => {
    await ensureAdmin("owner@shop.com", "first-password-123");
    expect(await ensureAdmin("owner@shop.com", "different-password-999")).toBe("exists");
    const u = await db.user.findUniqueOrThrow({ where: { email: "owner@shop.com" } });
    expect(await verifyPassword("first-password-123", u.passwordHash)).toBe(true);
    expect(await verifyPassword("different-password-999", u.passwordHash)).toBe(false);
  });
  it("resets the password (and re-activates) only when asked", async () => {
    await ensureAdmin("owner@shop.com", "first-password-123");
    await db.user.update({ where: { email: "owner@shop.com" }, data: { isActive: false } });
    expect(await ensureAdmin("owner@shop.com", "brand-new-password-1", { resetPassword: true })).toBe("password-reset");
    const u = await db.user.findUniqueOrThrow({ where: { email: "owner@shop.com" } });
    expect(await verifyPassword("brand-new-password-1", u.passwordHash)).toBe(true);
    expect(u.isActive).toBe(true);
    expect(await db.user.count()).toBe(1);
  });
  it.each([["", "long-enough-password"], ["not-an-email", "long-enough-password"], ["a@b", "long-enough-password"], ["a@b.co", "short"], ["a@b.co", ""]])(
    "rejects invalid input (%j, %j) without creating anything", async (email, pw) => {
      await expect(ensureAdmin(email, pw)).rejects.toThrow();
      expect(await db.user.count()).toBe(0);
    });
});
