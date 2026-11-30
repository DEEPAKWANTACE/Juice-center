import { db } from "./db";
import { globalSingleton } from "./singleton";
import { adminOrderInclude, toAdminOrderDTO, type AdminOrderDTO } from "./services/admin-orders";

/**
 * Live order feed (Server-Sent Events). The database is the source of truth: each tick re-reads
 * rows changed since a cursor. The query deliberately looks back LOOKBACK_MS before the cursor and
 * dedupes with a per-connection `seen` map, because a transaction that started earlier can commit
 * *after* a newer row, with a timestamp older than our cursor. Without the overlap that order would
 * never be delivered. Works across multiple app instances, with no extra infrastructure.
 */
export const LOOKBACK_MS = 15_000;
export const MAX_STREAMS = 20;

export type OrderEvent = { kind: "created" | "updated"; order: AdminOrderDTO };

const counter = globalSingleton("sse-streams", () => ({ active: 0 }));
export const activeStreamCount = () => counter.active;

export type StreamOptions = {
  since: Date;
  signal: AbortSignal;
  tickMs?: number;
  heartbeatMs?: number;
  /** Re-checked periodically; return false to end the stream (logged out / deactivated). */
  authCheck?: () => Promise<boolean>;
  authEveryMs?: number;
};

const enc = new TextEncoder();

export function createOrderEventStream(opts: StreamOptions): ReadableStream<Uint8Array> {
  const { since, signal, tickMs = 2000, heartbeatMs = 25_000, authCheck, authEveryMs = 60_000 } = opts;
  let timers: ReturnType<typeof setInterval>[] = [];
  let closed = false;
  let controllerRef: ReadableStreamDefaultController<Uint8Array> | undefined;

  const cleanup = () => {
    if (closed) return;
    closed = true;
    counter.active--;
    timers.forEach(clearInterval);
    timers = [];
    try { controllerRef?.close(); } catch { /* already closed */ }
  };

  return new ReadableStream<Uint8Array>({
    start(controller) {
      controllerRef = controller;
      counter.active++;
      const send = (chunk: string) => { if (!closed) controller.enqueue(enc.encode(chunk)); };
      send("retry: 3000\n\n");

      let cursor = since;
      const seen = new Map<string, number>(); // order id -> updatedAt ms already sent
      let running = false;

      const tick = async () => {
        if (running || closed) return;
        running = true;
        try {
          const rows = await db.order.findMany({
            where: { updatedAt: { gt: new Date(cursor.getTime() - LOOKBACK_MS) } },
            orderBy: [{ updatedAt: "asc" }, { id: "asc" }],
            take: 100,
            include: adminOrderInclude,
          });
          for (const row of rows) {
            const ms = row.updatedAt.getTime();
            if (seen.get(row.id) === ms) continue;
            seen.set(row.id, ms);
            const event: OrderEvent = { kind: row.status === "PENDING" ? "created" : "updated", order: toAdminOrderDTO(row) };
            send(`id: ${row.updatedAt.toISOString()}\nevent: order\ndata: ${JSON.stringify(event)}\n\n`);
            if (row.updatedAt > cursor) cursor = row.updatedAt;
          }
          for (const [id, ms] of seen) if (ms < cursor.getTime() - LOOKBACK_MS * 2) seen.delete(id);
        } catch (e) {
          console.error("order event tick failed:", e); // keep the stream alive; next tick retries
        } finally {
          running = false;
        }
      };

      timers.push(setInterval(tick, tickMs));
      timers.push(setInterval(() => send(`event: ping\ndata: ${Date.now()}\n\n`), heartbeatMs));
      if (authCheck) {
        timers.push(setInterval(async () => {
          if (closed) return;
          if (!(await authCheck().catch(() => true))) { send("event: unauthorized\ndata: {}\n\n"); cleanup(); }
        }, authEveryMs));
      }
      signal.addEventListener("abort", cleanup, { once: true });
      if (signal.aborted) cleanup();
      void tick(); // catch-up immediately
    },
    cancel: cleanup,
  });
}
