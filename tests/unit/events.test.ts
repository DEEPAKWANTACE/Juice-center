import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OrderStatus } from "@prisma/client";

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/navigation", () => ({ redirect: () => { throw new Error("redirect"); } }));

import { GET as eventsRoute } from "@/app/api/admin/events/route";
import { LOOKBACK_MS, MAX_STREAMS, activeStreamCount, createOrderEventStream, type OrderEvent } from "@/lib/server/events";
import { adminCookie } from "../helpers/auth";
import { jsonRequest } from "../helpers/http";
import { resetDb, testDb } from "../helpers/db";

const db = testDb();
let n = 0;
const open: AbortController[] = [];

beforeEach(async () => { await resetDb(db); });
afterEach(() => { open.splice(0).forEach((c) => c.abort()); });
afterAll(() => db.$disconnect());

async function mk(status: OrderStatus = "PENDING", over: Record<string, unknown> = {}) {
  n++;
  return db.order.create({
    data: {
      publicId: `ev-${n}`.padEnd(22, "x"), businessDate: new Date("2026-11-30"), orderNumber: n, status, totalPaise: 1000,
      idempotencyKey: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
      items: { create: { productName: "Mango", unitPricePaise: 1000, quantity: 1, subtotalPaise: 1000 } },
      ...over,
    },
  });
}

type Parsed = { event: string; id?: string; data: string };
/** Minimal SSE client over a ReadableStream. */
function reader(stream: ReadableStream<Uint8Array>) {
  const r = stream.getReader();
  const dec = new TextDecoder();
  let buf = "";
  const events: Parsed[] = [];
  let done = false;
  const pump = (async () => {
    for (;;) {
      const { value, done: d } = await r.read().catch(() => ({ value: undefined, done: true }));
      if (d) { done = true; return; }
      buf += dec.decode(value);
      let i: number;
      while ((i = buf.indexOf("\n\n")) >= 0) {
        const block = buf.slice(0, i); buf = buf.slice(i + 2);
        const ev: Parsed = { event: "message", data: "" };
        for (const line of block.split("\n")) {
          if (line.startsWith("event: ")) ev.event = line.slice(7);
          else if (line.startsWith("data: ")) ev.data += line.slice(6);
          else if (line.startsWith("id: ")) ev.id = line.slice(4);
        }
        if (block.startsWith("retry:") || ev.data || ev.event !== "message") events.push(ev);
      }
    }
  })();
  const waitFor = async (pred: (e: Parsed[]) => boolean, ms = 3000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) { if (pred(events)) return events; await new Promise((r) => setTimeout(r, 20)); }
    throw new Error(`timed out; got ${JSON.stringify(events.map((e) => e.event))}`);
  };
  const orders = () => events.filter((e) => e.event === "order").map((e) => JSON.parse(e.data) as OrderEvent);
  return { events, orders, waitFor, isDone: () => done, pump };
}

function start(over: Partial<Parameters<typeof createOrderEventStream>[0]> = {}) {
  const ac = new AbortController();
  open.push(ac);
  const stream = createOrderEventStream({ since: new Date(), signal: ac.signal, tickMs: 30, ...over });
  return { ac, ...reader(stream) };
}

describe("order event stream", () => {
  it("announces new orders as they are placed (kind=created) with an id cursor", async () => {
    const s = start({ since: new Date(Date.now() - 1000) });
    const o = await mk("PENDING");
    await s.waitFor(() => s.orders().length >= 1);
    const [ev] = s.orders();
    expect(ev.kind).toBe("created");
    expect(ev.order).toMatchObject({ id: o.id, orderNumber: o.orderNumber, status: "PENDING", items: [{ name: "Mango" }] });
    expect(s.events.find((e) => e.event === "order")!.id).toBe(o.updatedAt.toISOString());
    expect(s.events[0].event).toBe("message"); // retry hint first
  });

  it("announces status changes (kind=updated) exactly once each", async () => {
    const o = await mk("PENDING", { updatedAt: new Date(Date.now() - 10 * 60_000) }); // old: nothing to catch up on
    const s = start({ since: new Date() });
    await db.order.update({ where: { id: o.id }, data: { status: "ACCEPTED" } });
    await s.waitFor(() => s.orders().length >= 1);
    await new Promise((r) => setTimeout(r, 300)); // several more ticks: must not re-send
    expect(s.orders().filter((e) => e.order.status === "ACCEPTED")).toHaveLength(1);
    expect(s.orders()[0].kind).toBe("updated");
    await db.order.update({ where: { id: o.id }, data: { status: "PREPARING" } });
    await s.waitFor(() => s.orders().some((e) => e.order.status === "PREPARING"));
  });

  it("never exposes the idempotency key or other internals", async () => {
    const s = start({ since: new Date(Date.now() - 1000) });
    await mk();
    await s.waitFor(() => s.orders().length >= 1);
    expect(s.events.map((e) => e.data).join()).not.toMatch(/idempotency/i);
  });

  it("catches up on changes since the cursor, and skips older ones", async () => {
    const old = await mk("READY", { updatedAt: new Date(Date.now() - 10 * 60_000) });
    const recent = await mk("PENDING");
    const s = start({ since: new Date(Date.now() - 60_000) }); // reconnect after a minute offline
    await s.waitFor(() => s.orders().length >= 1);
    const ids = s.orders().map((e) => e.order.id);
    expect(ids).toContain(recent.id);
    expect(ids).not.toContain(old.id);
  });

  it("still delivers an order whose transaction committed late (timestamp older than the cursor)", async () => {
    const s = start({ since: new Date(Date.now() - 1000) });
    const first = await mk("PENDING");
    await s.waitFor(() => s.orders().length >= 1); // cursor has now advanced to ~now
    // a slow transaction that started 5 s ago finally commits: its updatedAt is behind the cursor
    const late = await mk("PENDING", { updatedAt: new Date(Date.now() - 5000) });
    await s.waitFor(() => s.orders().some((e) => e.order.id === late.id));
    expect(s.orders().filter((e) => e.order.id === first.id)).toHaveLength(1);
  });

  it(`does not look back further than ${LOOKBACK_MS / 1000}s`, async () => {
    const s = start({ since: new Date() });
    await mk("PENDING", { updatedAt: new Date(Date.now() - 5 * 60_000) });
    await new Promise((r) => setTimeout(r, 250));
    expect(s.orders()).toHaveLength(0);
  });

  it("sends heartbeats so clients can detect a dead connection", async () => {
    const s = start({ heartbeatMs: 40 });
    await s.waitFor((e) => e.filter((x) => x.event === "ping").length >= 2);
  });

  it("stops (and frees its slot) when the client disconnects", async () => {
    const before = activeStreamCount();
    const s = start();
    expect(activeStreamCount()).toBe(before + 1);
    s.ac.abort();
    await s.pump;
    expect(s.isDone()).toBe(true);
    expect(activeStreamCount()).toBe(before);
  });

  it("ends with an 'unauthorized' event when the session stops being valid", async () => {
    let ok = true;
    const s = start({ authCheck: async () => ok, authEveryMs: 40 });
    ok = false;
    await s.waitFor((e) => e.some((x) => x.event === "unauthorized"));
    await s.pump;
    expect(s.isDone()).toBe(true);
  });

  it("survives a transient database error and keeps delivering", async () => {
    const spy = vi.spyOn(db.order, "findMany");
    // the stream uses the app's own client (same DATABASE_URL), so break that one instead
    const { db: appDb } = await import("@/lib/server/db");
    const real = appDb.order.findMany.bind(appDb.order);
    const fail = vi.spyOn(appDb.order, "findMany").mockRejectedValueOnce(new Error("db down") as never);
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const s = start({ since: new Date(Date.now() - 1000) });
    await mk("PENDING");
    await s.waitFor(() => s.orders().length >= 1);
    expect(fail).toHaveBeenCalled();
    fail.mockRestore(); quiet.mockRestore(); spy.mockRestore();
    void real;
  });
});

describe("GET /api/admin/events", () => {
  it("401 without a session", async () => {
    const res = await eventsRoute(jsonRequest("/api/admin/events", { method: "GET" }), {} as never);
    expect(res.status).toBe(401);
  });

  it("opens an event stream for a logged-in admin and honours Last-Event-ID", async () => {
    const cookie = await adminCookie(db);
    const o = await mk("PENDING");
    const ac = new AbortController(); open.push(ac);
    const req = new Request("http://localhost:3300/api/admin/events", {
      headers: { cookie, "last-event-id": new Date(Date.now() - 5000).toISOString() }, signal: ac.signal,
    });
    const res = await eventsRoute(req, {} as never);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    expect(res.headers.get("cache-control")).toContain("no-transform");
    const s = reader(res.body!);
    await s.waitFor(() => s.orders().some((e) => e.order.id === o.id));
  });

  it("ignores a garbage cursor instead of failing", async () => {
    const cookie = await adminCookie(db);
    const ac = new AbortController(); open.push(ac);
    const res = await eventsRoute(new Request("http://localhost:3300/api/admin/events?since=lol", { headers: { cookie }, signal: ac.signal }), {} as never);
    expect(res.status).toBe(200);
  });

  it("caps concurrent streams", async () => {
    const cookie = await adminCookie(db);
    const acs: AbortController[] = [];
    const streams = [];
    while (activeStreamCount() < MAX_STREAMS) {
      const ac = new AbortController(); acs.push(ac); open.push(ac);
      streams.push(createOrderEventStream({ since: new Date(), signal: ac.signal, tickMs: 5000 }).getReader());
    }
    const res = await eventsRoute(new Request("http://localhost:3300/api/admin/events", { headers: { cookie } }), {} as never);
    expect(res.status).toBe(429);
    acs.forEach((a) => a.abort());
  });
});
