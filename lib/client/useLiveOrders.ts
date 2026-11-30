"use client";

import { useEffect, useRef, useState } from "react";
import { goToLogin } from "./api";
import type { AdminOrderDTO } from "@/lib/server/services/admin-orders";

export type LiveStatus = "connecting" | "live" | "reconnecting" | "polling";

const POLL_MS = 5_000;
const WATCHDOG_MS = 15_000;
const STALL_MS = 60_000; // server pings every 25 s; silence this long means a dead connection
const LOOKBACK_MS = 15_000; // keep in sync with lib/server/events.ts
const FALLBACK_RETRY_MS = 10_000;

/**
 * Keeps the dashboard in sync with the server:
 *  1. Server-Sent Events (instant). EventSource auto-reconnects on network blips.
 *  2. If the stream is refused/blocked (proxy, HTTP error) -> poll every 5 s and retry SSE.
 *  3. A watchdog replaces a connection that has gone silent, and we reconnect + catch up
 *     immediately when the tablet wakes up or regains network.
 * `onOrders` receives order versions; the caller de-duplicates (see mergeOrders).
 */
export function useLiveOrders(asOf: string, onOrders: (orders: AdminOrderDTO[]) => void): LiveStatus {
  const [status, setStatus] = useState<LiveStatus>("connecting");
  const handler = useRef(onOrders);
  useEffect(() => { handler.current = onOrders; });

  useEffect(() => {
    let es: EventSource | null = null;
    let cursor = asOf;
    let lastMsg = Date.now();
    let failures = 0;
    let disposed = false;
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let live = false;

    const track = (orders: AdminOrderDTO[]) => {
      for (const o of orders) if (o.updatedAt > cursor) cursor = o.updatedAt;
    };
    const since = () => new Date(Date.parse(cursor) - LOOKBACK_MS).toISOString();

    async function poll() {
      try {
        const res = await fetch(`/api/admin/orders?since=${encodeURIComponent(since())}&pageSize=50`, { cache: "no-store" });
        if (res.status === 401) { goToLogin(); return; }
        if (!res.ok) return;
        const orders: AdminOrderDTO[] = (await res.json()).data.orders;
        track(orders);
        if (orders.length > 0) handler.current(orders);
      } catch { /* offline: next tick retries */ }
    }
    const startPolling = () => {
      if (pollTimer || disposed) return;
      setStatus("polling");
      void poll();
      pollTimer = setInterval(poll, POLL_MS);
    };
    const stopPolling = () => {
      if (pollTimer) clearInterval(pollTimer);
      pollTimer = null;
    };

    function connect() {
      if (disposed) return;
      es?.close();
      lastMsg = Date.now();
      const source = new EventSource(`/api/admin/events?since=${encodeURIComponent(since())}`);
      es = source;
      source.onopen = () => {
        failures = 0;
        live = true;
        lastMsg = Date.now();
        stopPolling();
        setStatus("live");
      };
      source.addEventListener("order", (e) => {
        lastMsg = Date.now();
        const { order } = JSON.parse((e as MessageEvent).data) as { order: AdminOrderDTO };
        track([order]);
        handler.current([order]);
      });
      source.addEventListener("ping", () => { lastMsg = Date.now(); });
      source.addEventListener("unauthorized", () => goToLogin());
      source.onerror = () => {
        live = false;
        failures++;
        setStatus("reconnecting");
        if (source.readyState === EventSource.CLOSED) {
          // Fatal (HTTP error / blocked): the browser will not retry by itself
          source.close();
          startPolling();
          retryTimer = setTimeout(connect, FALLBACK_RETRY_MS);
        } else if (failures >= 3) {
          startPolling(); // keep data fresh while the browser keeps retrying
        }
      };
    }

    const reconnectNow = () => {
      if (disposed) return;
      if (retryTimer) clearTimeout(retryTimer);
      void poll(); // catch up immediately
      connect();
    };
    const onVisible = () => { if (document.visibilityState === "visible") reconnectNow(); };
    const watchdog = setInterval(() => {
      if (live && Date.now() - lastMsg > STALL_MS) { live = false; setStatus("reconnecting"); connect(); }
    }, WATCHDOG_MS);

    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", reconnectNow);
    connect();

    return () => {
      disposed = true;
      es?.close();
      stopPolling();
      if (retryTimer) clearTimeout(retryTimer);
      clearInterval(watchdog);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", reconnectNow);
    };
  }, [asOf]);

  return status;
}
