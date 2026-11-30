"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError, apiFetch } from "@/lib/client/api";
import { describeNewOrders, mergeOrders, overlayPending } from "@/lib/client/live";
import { sendStatus } from "@/lib/client/orders";
import { useLiveOrders, type LiveStatus } from "@/lib/client/useLiveOrders";
import { useOrderAlerts } from "@/lib/client/useOrderAlerts";
import { formatPaise } from "@/lib/shared/money";
import type { AdminOrderDTO, Dashboard as DashboardData } from "@/lib/server/services/admin-orders";
import type { OrderStatus } from "@/lib/shared/status";
import AcceptingToggle from "@/components/admin/AcceptingToggle";
import OrderActions from "@/components/admin/OrderActions";
import OrderCard from "@/components/admin/OrderCard";
import { STATUS_STYLE } from "@/components/admin/StatusBadge";

type Data = DashboardData & { activeOrders: AdminOrderDTO[] };
type Summary = Omit<Data, "activeOrders">;
const COLUMNS: OrderStatus[] = ["PENDING", "ACCEPTED", "PREPARING", "READY"];
const PAGE_TITLE = "Orders";

const LIVE_LABEL: Record<LiveStatus, { text: string; cls: string }> = {
  connecting: { text: "Connecting…", cls: "bg-zinc-100 text-zinc-700" },
  live: { text: "Live", cls: "bg-green-100 text-green-800" },
  reconnecting: { text: "Reconnecting…", cls: "bg-amber-100 text-amber-900" },
  polling: { text: "Updating every 5 s", cls: "bg-amber-100 text-amber-900" },
};

export default function Dashboard({ initial }: { initial: Data }) {
  const { activeOrders: initialOrders, ...initialSummary } = initial;
  const [summary, setSummary] = useState<Summary>(initialSummary);
  const [orders, setOrdersState] = useState(initialOrders);
  const [tab, setTab] = useState<OrderStatus>("PENDING");
  const [now, setNow] = useState(() => Date.now());
  const [error, setError] = useState<string | null>(null); // refresh problems
  const [notice, setNotice] = useState<string | null>(null); // problems from a status tap
  const [alertNote, setAlertNote] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [fresh, setFresh] = useState<{ id: string; number: number }[]>([]); // unacknowledged new orders

  // Refs mirror state that async callbacks need to read synchronously
  const ordersRef = useRef(initialOrders);
  const pendingRef = useRef<Set<string>>(new Set());
  const knownRef = useRef<Set<string>>(new Set(initialOrders.map((o) => o.id)));
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());

  const alerts = useOrderAlerts();

  const commitOrders = useCallback((next: AdminOrderDTO[]) => {
    ordersRef.current = next;
    setOrdersState(next);
  }, []);
  const setPendingIds = (ids: Set<string>) => {
    pendingRef.current = ids;
    setPending(new Set(ids));
  };

  // keep "2 min ago" labels fresh
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const { activeOrders, ...rest } = await apiFetch<Data>("/api/admin/dashboard");
      setSummary(rest);
      commitOrders(overlayPending(activeOrders, ordersRef.current, pendingRef.current));
      activeOrders.forEach((o) => knownRef.current.add(o.id));
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not refresh");
    }
    setLoading(false);
  }, [commitOrders]);

  // Tiles come from the server; coalesce bursts of events into one refresh
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scheduleRefresh = useCallback(() => {
    if (refreshTimer.current) clearTimeout(refreshTimer.current);
    refreshTimer.current = setTimeout(() => void refresh(), 400);
  }, [refresh]);
  useEffect(() => () => { if (refreshTimer.current) clearTimeout(refreshTimer.current); }, []);

  // ---- live updates
  const onLiveOrders = useCallback((incoming: AdminOrderDTO[]) => {
    const r = mergeOrders(ordersRef.current, incoming, pendingRef.current, knownRef.current);
    incoming.forEach((o) => knownRef.current.add(o.id));
    if (r.changed) {
      commitOrders(r.orders);
      scheduleRefresh();
    }
    if (r.newOrders.length > 0) {
      setFresh((f) => [...f, ...r.newOrders.filter((n) => !f.some((x) => x.id === n.id)).map((n) => ({ id: n.id, number: n.orderNumber }))]);
      setTab("PENDING");
      r.newOrders.forEach((o) => alerts.alertNewOrder(o));
    }
  }, [commitOrders, scheduleRefresh, alerts]);
  const live = useLiveOrders(summary.asOf, onLiveOrders);

  // Tab title badge: visible even when the tablet is showing another tab/app
  const pendingCount = useMemo(() => orders.filter((o) => o.status === "PENDING").length, [orders]);
  useEffect(() => {
    document.title = pendingCount > 0 ? `(${pendingCount}) New orders` : PAGE_TITLE;
    return () => { document.title = PAGE_TITLE; };
  }, [pendingCount]);

  // ---- status taps
  const replaceOrder = (order: AdminOrderDTO) => commitOrders(ordersRef.current.map((o) => (o.id === order.id ? order : o)));

  async function moveOrder(order: AdminOrderDTO, to: OrderStatus) {
    if (pendingRef.current.has(order.id)) return;
    setNotice(null);
    setFresh((f) => f.filter((x) => x.id !== order.id)); // acting on it acknowledges it
    setPendingIds(new Set(pendingRef.current).add(order.id));
    replaceOrder({ ...order, status: to }); // optimistic; the button stays disabled until the server answers
    const r = await sendStatus(order.id, to, order.orderNumber);
    const rest = new Set(pendingRef.current);
    rest.delete(order.id);
    setPendingIds(rest);
    if (r.ok) {
      replaceOrder(r.order);
      if (!["COMPLETED", "CANCELLED"].includes(r.order.status)) setTab(r.order.status);
    } else {
      replaceOrder(order); // roll back
      setNotice(r.message);
    }
    void refresh(); // recompute tiles; drops finished orders; resolves conflicts with the real state
  }

  async function onToggleNotify() {
    setAlertNote(await alerts.toggleNotify());
  }

  const { counts } = summary;
  const tiles: { label: string; value: string | number; emphasis?: boolean }[] = [
    { label: "Today's orders", value: counts.total },
    { label: "Pending", value: counts.pending, emphasis: counts.pending > 0 },
    { label: "Accepted", value: counts.accepted },
    { label: "Preparing", value: counts.preparing },
    { label: "Ready", value: counts.ready },
    { label: "Completed", value: counts.completed },
    { label: "Today's sales", value: formatPaise(summary.salesPaise) },
  ];
  const freshIds = new Set(fresh.map((f) => f.id));
  const toggle = "rounded-lg border px-3 py-2 text-sm font-medium";

  return (
    <main className="p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-semibold">Orders</h1>
          <span role="status" className={`rounded-full px-3 py-1 text-xs font-bold ${LIVE_LABEL[live].cls}`}>
            <span aria-hidden>● </span>{LIVE_LABEL[live].text}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <AcceptingToggle initial={summary.acceptingOrders} />
          <button onClick={alerts.toggleSound} aria-pressed={alerts.sound} className={`${toggle} ${alerts.sound ? "border-green-600 bg-green-50 text-green-800" : "border-zinc-300"}`}>
            {alerts.sound ? "🔔 Sound on" : "🔕 Sound off"}
          </button>
          {alerts.notifySupported && (
            <button onClick={onToggleNotify} aria-pressed={alerts.notify} className={`${toggle} ${alerts.notify ? "border-green-600 bg-green-50 text-green-800" : "border-zinc-300"}`}>
              {alerts.notify ? "Notifications on" : "Notifications off"}
            </button>
          )}
          <button onClick={refresh} disabled={loading} className={`${toggle} border-zinc-300 disabled:opacity-50`}>
            {loading ? "Refreshing…" : "Refresh"}
          </button>
        </div>
      </div>

      {fresh.length > 0 && (
        <div role="alert" className="mb-3 flex items-center justify-between gap-3 rounded-xl bg-orange-600 px-4 py-3 text-lg font-bold text-white">
          <span>{describeNewOrders(fresh.map((f) => f.number))}</span>
          <button onClick={() => setFresh([])} className="rounded-lg bg-white/20 px-3 py-1 text-sm font-semibold">Dismiss</button>
        </div>
      )}
      <p role="alert" aria-live="polite" className="min-h-5 text-sm font-medium text-red-700">{notice ?? error}</p>
      {alertNote && <p className="mb-2 text-sm text-amber-800">{alertNote}</p>}

      <section aria-label="Today" className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
        {tiles.map((t) => (
          <div key={t.label} className={`rounded-xl border p-3 ${t.emphasis ? "border-amber-300 bg-amber-50" : "border-zinc-200 bg-white"}`}>
            <div className="text-xs text-zinc-600">{t.label}</div>
            <div className="text-2xl font-bold">{t.value}</div>
          </div>
        ))}
      </section>

      {/* Phone: one status at a time via tabs. Tablet/desktop: all columns side by side. */}
      <div role="tablist" aria-label="Order status" className="mb-3 flex gap-2 overflow-x-auto md:hidden">
        {COLUMNS.map((s) => {
          const n = orders.filter((o) => o.status === s).length;
          return (
            <button key={s} role="tab" aria-selected={tab === s} onClick={() => setTab(s)}
              className={`whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold ${tab === s ? "bg-orange-600 text-white" : "bg-zinc-100"}`}>
              {STATUS_STYLE[s].label} ({n})
            </button>
          );
        })}
      </div>

      <div className="grid gap-4 md:grid-cols-4">
        {COLUMNS.map((s) => {
          const list = orders.filter((o) => o.status === s);
          return (
            <section key={s} aria-label={STATUS_STYLE[s].label} className={`${tab === s ? "block" : "hidden"} md:block`}>
              <h2 className="mb-2 hidden text-sm font-bold uppercase tracking-wide text-zinc-600 md:block">
                {STATUS_STYLE[s].label} ({list.length})
              </h2>
              {list.length === 0 ? (
                <p className="rounded-xl border border-dashed border-zinc-300 p-4 text-center text-sm text-zinc-500">
                  {s === "PENDING" ? "No new orders" : "Nothing here"}
                </p>
              ) : (
                <div className="space-y-3">
                  {list.map((o) => (
                    <OrderCard
                      key={o.id}
                      order={o}
                      now={now}
                      highlight={freshIds.has(o.id)}
                      actions={<OrderActions order={o} busy={pending.has(o.id)} onMove={(to) => moveOrder(o, to)} />}
                    />
                  ))}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </main>
  );
}
