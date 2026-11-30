import Link from "next/link";
import OrderRow from "@/components/admin/OrderRow";
import Pagination from "@/components/admin/Pagination";
import { listOrders } from "@/lib/server/services/admin-orders";
import { businessDateString } from "@/lib/shared/business-date";
import { orderListQuery } from "@/lib/shared/admin-queries";
import { ORDER_STATUSES } from "@/lib/shared/status";
import { STATUS_STYLE } from "@/components/admin/StatusBadge";

export const metadata = { title: "All orders" };
export const dynamic = "force-dynamic";

export default async function OrdersPage({ searchParams }: PageProps<"/admin/orders">) {
  const raw = Object.fromEntries(Object.entries(await searchParams).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));
  const parsed = orderListQuery.safeParse(raw); // bad input falls back to defaults rather than erroring
  const q = parsed.success ? parsed.data : orderListQuery.parse({});
  const date = q.date ?? businessDateString();
  const result = await listOrders({ statuses: q.status, date, page: q.page, pageSize: q.pageSize });

  const href = (over: Record<string, string | number | undefined>) => {
    const p = new URLSearchParams();
    const base = { status: q.status?.join(","), date, page: 1, ...over };
    for (const [k, v] of Object.entries(base)) if (v !== undefined && v !== "") p.set(k, String(v));
    return `/admin/orders?${p}`;
  };
  const tab = "inline-flex min-h-11 items-center whitespace-nowrap rounded-full px-4 text-sm font-semibold";

  return (
    <main className="mx-auto max-w-3xl p-4">
      <h1 className="mb-3 text-2xl font-semibold">Orders</h1>
      <form className="mb-3 flex items-end gap-2" action="/admin/orders">
        <label className="text-sm font-medium">Date
          <input type="date" name="date" defaultValue={date} className="mt-1 block rounded-lg border border-zinc-300 px-3 py-2" />
        </label>
        {q.status && <input type="hidden" name="status" value={q.status.join(",")} />}
        <button className="rounded-lg border border-zinc-300 px-4 py-2">Show</button>
      </form>
      <div className="mb-3 flex gap-2 overflow-x-auto">
        <Link href={href({ status: undefined })} className={`${tab} ${!q.status ? "bg-orange-600 text-white" : "bg-zinc-100"}`}>All</Link>
        {ORDER_STATUSES.map((s) => (
          <Link key={s} href={href({ status: s })} className={`${tab} ${q.status?.length === 1 && q.status[0] === s ? "bg-orange-600 text-white" : "bg-zinc-100"}`}>
            {STATUS_STYLE[s].label}
          </Link>
        ))}
      </div>

      {result.orders.length === 0 ? (
        <p className="rounded-lg border border-dashed border-zinc-300 p-6 text-center text-zinc-600">No orders for this selection.</p>
      ) : (
        <ul className="divide-y divide-zinc-200 rounded-lg border border-zinc-200 bg-white">
          {result.orders.map((o) => <OrderRow key={o.id} order={o} />)}
        </ul>
      )}
      <Pagination page={result.page} pageSize={result.pageSize} total={result.total} hrefFor={(p) => href({ page: p })} />
    </main>
  );
}
