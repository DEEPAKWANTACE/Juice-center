"use client";

import type { AdminOrderDTO } from "@/lib/server/services/admin-orders";
import { ACTION_LABEL, isFinalStatus, nextStatus, type OrderStatus } from "@/lib/shared/status";

const PRIMARY: Record<string, string> = {
  ACCEPTED: "bg-blue-600", PREPARING: "bg-violet-600", READY: "bg-green-600", COMPLETED: "bg-zinc-800",
};

/**
 * One big button for the next step, and a quiet Cancel. Presentational: the parent owns the
 * request and the `busy` flag, so the button stays disabled until the server has confirmed
 * (a second tap can never race the first).
 */
export default function OrderActions({
  order, busy, onMove,
}: {
  order: Pick<AdminOrderDTO, "orderNumber" | "status">;
  busy: boolean;
  onMove: (to: OrderStatus) => void;
}) {
  const next = nextStatus(order.status);
  if (isFinalStatus(order.status) || !next) return null;
  return (
    <div>
      <button
        onClick={() => onMove(next)}
        disabled={busy}
        className={`min-h-14 w-full rounded-xl px-4 text-lg font-extrabold uppercase tracking-wide text-white disabled:opacity-60 ${PRIMARY[next]}`}
      >
        {busy ? "Updating…" : ACTION_LABEL[next]}
      </button>
      <button
        onClick={() => { if (confirm(`Cancel order #${order.orderNumber}?`)) onMove("CANCELLED"); }}
        disabled={busy}
        className="mt-2 w-full rounded-lg py-2 text-sm text-red-700 underline disabled:opacity-60"
      >
        Cancel order
      </button>
    </div>
  );
}
