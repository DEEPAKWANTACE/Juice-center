import Link from "next/link";
import { notFound } from "next/navigation";
import StatusBadge from "@/components/admin/StatusBadge";
import { AppError } from "@/lib/server/errors";
import { getAdminOrder } from "@/lib/server/services/admin-orders";
import { uuidSchema } from "@/lib/shared/schemas";
import { formatPaise } from "@/lib/shared/money";
import { formatDayTime } from "@/lib/client/time";
import OrderDetailActions from "./OrderDetailActions";

export const metadata = { title: "Order details" };
export const dynamic = "force-dynamic";

export default async function OrderDetailPage({ params }: PageProps<"/admin/orders/[id]">) {
  const id = uuidSchema.safeParse((await params).id);
  if (!id.success) notFound();
  const order = await getAdminOrder(id.data).catch((e) => {
    if (e instanceof AppError && e.code === "NOT_FOUND") notFound();
    throw e;
  });

  const timeline = [
    ["Placed", order.createdAt], ["Accepted", order.acceptedAt], ["Ready", order.readyAt],
    ["Completed", order.completedAt], ["Cancelled", order.cancelledAt],
  ].filter((t): t is [string, string] => Boolean(t[1]));

  return (
    <main className="mx-auto max-w-xl p-4">
      <Link href="/admin/orders" className="inline-flex min-h-11 items-center text-sm text-zinc-600 underline">← All orders</Link>
      <div className="mt-3 flex items-center justify-between">
        <h1 className="text-4xl font-extrabold">#{order.orderNumber}</h1>
        <StatusBadge status={order.status} />
      </div>

      <ul className="mt-4 divide-y divide-zinc-200 rounded-xl border border-zinc-200 bg-white px-4">
        {order.items.map((i, idx) => (
          <li key={idx} className="flex justify-between gap-3 py-3">
            <span><span className="font-bold">{i.quantity} ×</span> {i.name}
              <span className="block text-xs text-zinc-500">{formatPaise(i.unitPricePaise)} each</span></span>
            <span className="font-medium">{formatPaise(i.subtotalPaise)}</span>
          </li>
        ))}
        <li className="flex justify-between py-3 text-lg font-bold"><span>Total</span><span>{formatPaise(order.totalPaise)}</span></li>
      </ul>

      <div className="mt-4"><OrderDetailActions order={order} /></div>

      {order.note && <p className="mt-3 rounded-lg bg-amber-50 p-3 text-amber-900">Note: {order.note}</p>}
      {order.qrLabel && <p className="mt-3 text-sm text-zinc-600">Placed from: {order.qrLabel}</p>}

      <h2 className="mb-2 mt-6 text-sm font-semibold uppercase tracking-wide text-zinc-500">Timeline</h2>
      <ol className="space-y-1 text-sm">
        {timeline.map(([label, at]) => <li key={label}><span className="inline-block w-24 font-medium">{label}</span>{formatDayTime(at)}</li>)}
      </ol>
    </main>
  );
}
