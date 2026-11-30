import type { OrderStatus } from "@/lib/shared/status";

export const STATUS_STYLE: Record<OrderStatus, { label: string; cls: string }> = {
  PENDING: { label: "Pending", cls: "bg-amber-100 text-amber-900" },
  ACCEPTED: { label: "Accepted", cls: "bg-blue-100 text-blue-900" },
  PREPARING: { label: "Preparing", cls: "bg-violet-100 text-violet-900" },
  READY: { label: "Ready", cls: "bg-green-100 text-green-900" },
  COMPLETED: { label: "Completed", cls: "bg-zinc-200 text-zinc-800" },
  CANCELLED: { label: "Cancelled", cls: "bg-red-100 text-red-900" },
};

/** Always text + colour (never colour alone). */
export default function StatusBadge({ status }: { status: OrderStatus }) {
  const s = STATUS_STYLE[status];
  return <span className={`inline-block rounded-full px-3 py-1 text-xs font-bold ${s.cls}`}>{s.label}</span>;
}
