import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "@/lib/server/auth/password";
import { businessDateString } from "@/lib/shared/business-date";

describe("password hashing", () => {
  it("verifies the right password and rejects wrong ones", async () => {
    const h = await hashPassword("correct horse battery");
    expect(h).not.toContain("correct");
    expect(await verifyPassword("correct horse battery", h)).toBe(true);
    expect(await verifyPassword("wrong", h)).toBe(false);
  });
  it("salts: same password hashes differently", async () => {
    expect(await hashPassword("same-password-1")).not.toBe(await hashPassword("same-password-1"));
  });
  it("rejects malformed stored values", async () => {
    expect(await verifyPassword("x", "garbage")).toBe(false);
  });
});

describe("businessDateString", () => {
  it("uses Asia/Kolkata, not UTC", () => {
    // 20:00 UTC on Nov 30 = 01:30 IST on Dec 1
    expect(businessDateString(new Date("2026-11-30T20:00:00Z"))).toBe("2026-12-01");
    expect(businessDateString(new Date("2026-11-30T18:00:00Z"))).toBe("2026-11-30");
  });
});
