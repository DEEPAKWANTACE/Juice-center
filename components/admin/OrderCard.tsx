import Link from "next/link";
import type { AdminOrderDTO } from "@/lib/server/services/admin-orders";
import { formatPaise } from "@/lib/shared/money";
import { timeAgo } from "@/lib/client/time";
import StatusBadge from "./StatusBadge";

/** Board card: what staff need at a glance. `actions` is where status buttons go. */
export default function OrderCard({
  order, now, highlight, actions,
}: { order: AdminOrderDTO; now: number; highlight?: boolean; actions?: React.ReactNode }) {
  const isNew = order.status === "PENDING";
  return (
    <article
      aria-label={`Order ${order.orderNumber}`}
      className={`rounded-2xl border-2 bg-white p-4 shadow-sm ${highlight ? "border-orange-500 ring-4 ring-orange-200" : isNew ? "border-amber-300" : "border-zinc-200"}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          {isNew && <div className="text-xs font-extrabold tracking-wide text-amber-700">NEW ORDER</div>}
          <div className="text-3xl font-extrabold leading-none">#{order.orderNumber}</div>
        </div>
        <div className="text-right">
          <StatusBadge status={order.status} />
          <div className="mt-1 text-xs text-zinc-600">{timeAgo(order.createdAt, now)}</div>
        </div>
      </div>

      <ul className="mt-3 space-y-0.5 text-base">
        {order.items.map((i, idx) => (
          <li key={idx}><span className="font-bold">{i.quantity} ×</span> {i.name}</li>
        ))}
      </ul>
      {order.note && <p className="mt-2 rounded-lg bg-amber-50 px-2 py-1 text-sm text-amber-900">Note: {order.note}</p>}

      <div className="mt-3 flex items-center justify-between">
        <span className="text-lg font-bold">Total: {formatPaise(order.totalPaise)}</span>
        <Link href={`/admin/orders/${order.id}`} className="inline-flex min-h-11 items-center px-2 text-sm text-zinc-600 underline">Details</Link>
      </div>
      {actions && <div className="mt-3">{actions}</div>}
    </article>
  );
}
