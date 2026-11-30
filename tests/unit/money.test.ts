import { describe, expect, it } from "vitest";
import { formatPaise, parseRupees } from "@/lib/shared/money";

describe("formatPaise", () => {
  it.each([[8000, "₹80"], [9950, "₹99.50"], [0, "₹0"], [120000, "₹1,200"], [5, "₹0.05"]])("%i -> %s", (p, out) => {
    expect(formatPaise(p)).toBe(out);
  });
});
describe("parseRupees", () => {
  it.each([["80", 8000], ["80.5", 8050], [" ₹1,200.00 ", 120000], ["0", 0], ["99.99", 9999]])("%j -> %i", (s, p) => {
    expect(parseRupees(s)).toBe(p);
  });
  it.each([[""], ["abc"], ["-5"], ["1.234"], ["1e3"], ["80."], [".5"], ["99999999"]])("rejects %j", (s) => {
    expect(parseRupees(s)).toBeNull();
  });
});
