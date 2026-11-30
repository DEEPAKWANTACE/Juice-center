import { describe, expect, it } from "vitest";
import type { AdminOrderDTO } from "@/lib/server/services/admin-orders";
import type { OrderStatus } from "@/lib/shared/status";
import { describeNewOrders, mergeOrders, overlayPending, summarizeItems } from "@/lib/client/live";

let n = 0;
function o(status: OrderStatus, over: Partial<AdminOrderDTO> = {}): AdminOrderDTO {
  n++;
  const t = new Date(Date.UTC(2026, 10, 30, 10, 0, n)).toISOString();
  return {
    id: `id-${n}`, publicId: `p${n}`, orderNumber: n, businessDate: "2026-11-30", status, totalPaise: 1000, note: null, qrLabel: null,
    createdAt: t, updatedAt: t, acceptedAt: null, readyAt: null, completedAt: null, cancelledAt: null,
    items: [{ name: "Mango", unitPricePaise: 1000, quantity: 2, subtotalPaise: 2000 }], ...over,
  };
}
const none = new Set<string>();
const later = (x: AdminOrderDTO, status: OrderStatus, secs = 60): AdminOrderDTO => ({
  ...x, status, updatedAt: new Date(Date.parse(x.updatedAt) + secs * 1000).toISOString(),
});

describe("mergeOrders", () => {
  it("adds a brand-new pending order and flags it for an alert", () => {
    const a = o("PENDING");
    const r = mergeOrders([], [a], none, none);
    expect(r.orders).toEqual([a]);
    expect(r.newOrders).toEqual([a]);
    expect(r.changed).toBe(true);
  });
  it("does not alert for orders already known (reconnect replays / snapshot orders)", () => {
    const a = o("PENDING");
    expect(mergeOrders([], [a], none, new Set([a.id])).newOrders).toEqual([]);
    expect(mergeOrders([a], [a], none, none).newOrders).toEqual([]);
  });
  it("does not alert when a non-pending order first appears (e.g. accepted on another tablet)", () => {
    expect(mergeOrders([], [o("ACCEPTED")], none, none).newOrders).toEqual([]);
  });
  it("ignores stale and duplicate versions", () => {
    const a = o("PENDING");
    const acc = later(a, "ACCEPTED");
    const cur = [acc];
    expect(mergeOrders(cur, [a], none, none).changed).toBe(false); // older version
    expect(mergeOrders(cur, [acc], none, none).changed).toBe(false); // same version
    expect(mergeOrders(cur, [a], none, none).orders).toBe(cur); // identity kept: no re-render
  });
  it("applies newer versions", () => {
    const a = o("PENDING");
    const r = mergeOrders([a], [later(a, "PREPARING")], none, none);
    expect(r.orders[0].status).toBe("PREPARING");
    expect(r.newOrders).toEqual([]);
  });
  it("removes orders that finished", () => {
    const a = o("READY"); const b = o("PENDING");
    expect(mergeOrders([a, b], [later(a, "COMPLETED")], none, none).orders).toEqual([b]);
    expect(mergeOrders([a, b], [later(b, "CANCELLED")], none, none).orders).toEqual([a]);
  });
  it("a finished order we never had changes nothing", () => {
    expect(mergeOrders([], [o("COMPLETED")], none, none).changed).toBe(false);
  });
  it("leaves orders alone while this user's own update is in flight", () => {
    const a = o("PENDING");
    const optimistic = { ...a, status: "ACCEPTED" as const };
    const r = mergeOrders([optimistic], [later(a, "PENDING", 1)], new Set([a.id]), none);
    expect(r.orders[0].status).toBe("ACCEPTED");
    expect(r.changed).toBe(false);
  });
  it("keeps oldest-first order regardless of arrival order", () => {
    const a = o("PENDING"); const b = o("PENDING"); const c = o("PENDING");
    expect(mergeOrders([], [c, a, b], none, none).orders.map((x) => x.id)).toEqual([a.id, b.id, c.id]);
  });
  it("handles a burst: several new orders at once", () => {
    const list = [o("PENDING"), o("PENDING"), o("PENDING")];
    expect(mergeOrders([], list, none, none).newOrders).toHaveLength(3);
  });
  it("applies versions of one order in updatedAt order even if delivered reversed", () => {
    const a = o("PENDING"); const v2 = later(a, "ACCEPTED", 10); const v3 = later(a, "PREPARING", 20);
    expect(mergeOrders([a], [v3, v2], none, none).orders[0].status).toBe("PREPARING");
  });
});

describe("overlayPending", () => {
  it("keeps our local copy of in-flight orders and takes the server's for the rest", () => {
    const a = o("PENDING"); const b = o("PENDING");
    const localA = { ...a, status: "ACCEPTED" as const };
    const out = overlayPending([a, b], [localA, b], new Set([a.id]));
    expect(out.find((x) => x.id === a.id)!.status).toBe("ACCEPTED");
    expect(out.find((x) => x.id === b.id)).toBe(b);
  });
  it("is a plain copy when nothing is pending", () => {
    const a = o("PENDING");
    expect(overlayPending([a], [], none)).toEqual([a]);
  });
});

describe("text helpers", () => {
  it("describes new orders", () => {
    expect(describeNewOrders([])).toBe("");
    expect(describeNewOrders([104])).toBe("New order #104");
    expect(describeNewOrders([1, 2, 3])).toBe("3 new orders: #1, #2, #3");
  });
  it("summarises items", () => {
    expect(summarizeItems(o("PENDING"))).toBe("2 × Mango");
  });
});
