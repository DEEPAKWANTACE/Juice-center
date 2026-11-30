import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { OrderStatus } from "@prisma/client";

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/navigation", () => ({ redirect: () => { throw new Error("redirect"); } }));

import { PATCH as statusRoute } from "@/app/api/admin/orders/[id]/status/route";
import { GET as publicStatus } from "@/app/api/orders/[publicId]/route";
import { ACTION_LABEL, ORDER_STATUSES, canTransition, isFinalStatus, nextStatus, requiredFrom } from "@/lib/shared/status";
import { adminCookie, idCtx } from "../helpers/auth";
import { jsonRequest } from "../helpers/http";
import { resetDb, testDb } from "../helpers/db";

const db = testDb();
let cookie: string;
let n = 0;

beforeEach(async () => {
  await resetDb(db);
  cookie = await adminCookie(db);
});
afterAll(() => db.$disconnect());

async function order(status: OrderStatus = "PENDING") {
  n++;
  return db.order.create({
    data: {
      publicId: `st-${n}`.padEnd(22, "x"), businessDate: new Date("2026-11-30"), orderNumber: n, status, totalPaise: 1000,
      idempotencyKey: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
      items: { create: { productName: "Mango", unitPricePaise: 1000, quantity: 1, subtotalPaise: 1000 } },
    },
  });
}
const move = (id: string, status: unknown, c: string | null = cookie, origin?: string | null) =>
  statusRoute(jsonRequest(`/api/admin/orders/${id}/status`, { method: "PATCH", body: { status }, cookie: c ?? undefined, origin }), idCtx(id));

describe("state machine (pure)", () => {
  const expected: Record<string, string[]> = {
    PENDING: ["ACCEPTED", "CANCELLED"], ACCEPTED: ["PREPARING", "CANCELLED"], PREPARING: ["READY", "CANCELLED"],
    READY: ["COMPLETED", "CANCELLED"], COMPLETED: [], CANCELLED: [],
  };
  it("allows exactly the documented transitions (full 6x6 matrix)", () => {
    for (const from of ORDER_STATUSES) {
      for (const to of ORDER_STATUSES) {
        expect(canTransition(from, to), `${from} -> ${to}`).toBe(expected[from].includes(to));
      }
    }
  });
  it("no status can reach itself or PENDING", () => {
    for (const s of ORDER_STATUSES) {
      expect(canTransition(s, s)).toBe(false);
      expect(canTransition(s, "PENDING")).toBe(false);
    }
  });
  it("nextStatus / requiredFrom / labels agree", () => {
    expect(nextStatus("PENDING")).toBe("ACCEPTED");
    expect(nextStatus("READY")).toBe("COMPLETED");
    expect(nextStatus("COMPLETED")).toBeNull();
    expect(requiredFrom("PREPARING")).toBe("ACCEPTED");
    expect(requiredFrom("CANCELLED")).toBeNull();
    expect(ACTION_LABEL.ACCEPTED).toBe("Accept");
    expect(isFinalStatus("COMPLETED") && isFinalStatus("CANCELLED") && !isFinalStatus("READY")).toBe(true);
  });
});

describe("PATCH /api/admin/orders/[id]/status", () => {
  it("walks the full flow and stamps each step", async () => {
    const o = await order();
    const seen: OrderStatus[] = [];
    for (const to of ["ACCEPTED", "PREPARING", "READY", "COMPLETED"] as const) {
      const res = await move(o.id, to);
      expect(res.status).toBe(200);
      seen.push((await res.json()).data.status);
    }
    expect(seen).toEqual(["ACCEPTED", "PREPARING", "READY", "COMPLETED"]);
    const row = await db.order.findUniqueOrThrow({ where: { id: o.id } });
    expect(row.acceptedAt && row.readyAt && row.completedAt).toBeTruthy();
    expect(row.cancelledAt).toBeNull();
    expect(row.updatedAt.getTime()).toBeGreaterThan(o.updatedAt.getTime()); // the live-update cursor depends on this
  });

  it.each([
    ["PENDING", "PREPARING"], ["PENDING", "READY"], ["PENDING", "COMPLETED"], ["ACCEPTED", "READY"],
    ["ACCEPTED", "ACCEPTED"], ["PREPARING", "ACCEPTED"], ["READY", "PREPARING"], ["COMPLETED", "READY"],
    ["COMPLETED", "CANCELLED"], ["CANCELLED", "ACCEPTED"], ["CANCELLED", "CANCELLED"],
  ] as const)("409 INVALID_TRANSITION for %s -> %s, leaving the order untouched", async (from, to) => {
    const o = await order(from);
    const res = await move(o.id, to);
    expect(res.status).toBe(409);
    const err = (await res.json()).error;
    expect(err.code).toBe("INVALID_TRANSITION");
    expect(err.details.currentStatus).toBe(from);
    expect((await db.order.findUniqueOrThrow({ where: { id: o.id } })).status).toBe(from);
  });

  it.each(["PENDING", "ACCEPTED", "PREPARING", "READY"] as const)("can cancel from %s and stamps cancelledAt", async (from) => {
    const o = await order(from);
    const res = await move(o.id, "CANCELLED");
    expect(res.status).toBe(200);
    const row = await db.order.findUniqueOrThrow({ where: { id: o.id } });
    expect(row.status).toBe("CANCELLED");
    expect(row.cancelledAt).not.toBeNull();
  });

  it.each([[{}], [{ status: "PENDING" }], [{ status: "DONE" }], [{ status: "accepted" }], [{ status: 1 }], [{ status: "ACCEPTED", extra: 1 }], ["x"]])(
    "400 for body %j", async (body) => {
      const o = await order();
      const res = await statusRoute(jsonRequest(`/api/admin/orders/${o.id}/status`, { method: "PATCH", body, cookie }), idCtx(o.id));
      expect(res.status).toBe(400);
    });

  it("404 for unknown and malformed ids", async () => {
    expect((await move("6f1d1f0e-8c1a-4b57-9c2b-3a4d5e6f7a8b", "ACCEPTED")).status).toBe(404);
    expect((await move("nope", "ACCEPTED")).status).toBe(404);
  });

  it("401 without session, 403 for a foreign origin, and the order is untouched", async () => {
    const o = await order();
    expect((await move(o.id, "ACCEPTED", null)).status).toBe(401);
    expect((await move(o.id, "ACCEPTED", cookie, "https://evil.test")).status).toBe(403);
    expect((await move(o.id, "ACCEPTED", cookie, null)).status).toBe(403);
    expect((await db.order.findUniqueOrThrow({ where: { id: o.id } })).status).toBe("PENDING");
  });

  it("two staff tapping Accept at the same instant: exactly one wins", async () => {
    const o = await order();
    const results = await Promise.all(Array.from({ length: 6 }, () => move(o.id, "ACCEPTED")));
    const codes = results.map((r) => r.status).sort();
    expect(codes).toEqual([200, 409, 409, 409, 409, 409]);
    expect((await db.order.findUniqueOrThrow({ where: { id: o.id } })).status).toBe("ACCEPTED");
  });

  it("Accept vs Cancel racing: one consistent final state, never both applied", async () => {
    const o = await order();
    const [a, c] = await Promise.all([move(o.id, "ACCEPTED"), move(o.id, "CANCELLED")]);
    expect([a.status, c.status].filter((s) => s === 200).length).toBeGreaterThanOrEqual(1);
    const row = await db.order.findUniqueOrThrow({ where: { id: o.id } });
    if (row.status === "CANCELLED") expect(row.cancelledAt).not.toBeNull();
    else expect(row.status).toBe("ACCEPTED");
  });

  it("a stale 'Preparing' tap on an order that is still Pending is refused", async () => {
    const o = await order();
    expect((await move(o.id, "PREPARING")).status).toBe(409);
  });

  it("the customer's status page reflects staff updates", async () => {
    const o = await order();
    await move(o.id, "ACCEPTED");
    await move(o.id, "PREPARING");
    const res = await publicStatus(jsonRequest("/x", { method: "GET" }), { params: Promise.resolve({ publicId: o.publicId }) });
    expect((await res.json()).data.status).toBe("PREPARING");
  });
});
