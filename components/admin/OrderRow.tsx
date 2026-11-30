import Link from "next/link";
import type { AdminOrderDTO } from "@/lib/server/services/admin-orders";
import { formatPaise } from "@/lib/shared/money";
import { formatDayTime } from "@/lib/client/time";
import StatusBadge from "./StatusBadge";

export default function OrderRow({ order }: { order: AdminOrderDTO }) {
  const summary = order.items.map((i) => `${i.quantity}× ${i.name}`).join(", ");
  return (
    <li>
      <Link href={`/admin/orders/${order.id}`} className="flex items-center gap-3 p-3 hover:bg-zinc-50">
        <span className="w-16 text-xl font-extrabold">#{order.orderNumber}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate">{summary}</span>
          <span className="text-xs text-zinc-600">{formatDayTime(order.createdAt)}</span>
        </span>
        <span className="font-bold">{formatPaise(order.totalPaise)}</span>
        <StatusBadge status={order.status} />
      </Link>
    </li>
  );
}
