import OrderRow from "@/components/admin/OrderRow";
import Pagination from "@/components/admin/Pagination";
import { getHistory } from "@/lib/server/services/admin-orders";
import { historyQuery } from "@/lib/shared/admin-queries";
import { businessDateString } from "@/lib/shared/business-date";
import { formatPaise } from "@/lib/shared/money";
import { ORDER_STATUSES } from "@/lib/shared/status";
import { STATUS_STYLE } from "@/components/admin/StatusBadge";

export const metadata = { title: "Order history" };
export const dynamic = "force-dynamic";

export default async function HistoryPage({ searchParams }: PageProps<"/admin/history">) {
  const raw = Object.fromEntries(Object.entries(await searchParams).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));
  const parsed = historyQuery.safeParse(raw);
  const q = parsed.success ? parsed.data : historyQuery.parse({});
  const today = businessDateString();
  const from = q.from ?? today;
  const to = q.to ?? today;
  const result = await getHistory({ statuses: q.status, from, to, page: q.page, pageSize: q.pageSize });

  const href = (page: number) => {
    const p = new URLSearchParams({ from, to, page: String(page) });
    if (q.status) p.set("status", q.status.join(","));
    return `/admin/history?${p}`;
  };
  const field = "mt-1 block rounded-lg border border-zinc-300 px-3 py-2";

  return (
    <main className="mx-auto max-w-3xl p-4">
      <h1 className="mb-3 text-2xl font-semibold">Order history</h1>
      {!parsed.success && <p role="alert" className="mb-2 rounded-lg bg-amber-50 p-2 text-sm text-amber-900">Those dates weren&apos;t valid, showing today instead.</p>}
      <form action="/admin/history" className="mb-4 flex flex-wrap items-end gap-2">
        <label className="text-sm font-medium">From<input type="date" name="from" defaultValue={from} className={field} /></label>
        <label className="text-sm font-medium">To<input type="date" name="to" defaultValue={to} className={field} /></label>
        <label className="text-sm font-medium">Status
          <select name="status" defaultValue={q.status?.length === 1 ? q.status[0] : ""} className={field}>
            <option value="">All</option>
            {ORDER_STATUSES.map((s) => <option key={s} value={s}>{STATUS_STYLE[s].label}</option>)}
          </select>
        </label>
        <button className="rounded-lg bg-orange-600 px-5 py-2 font-semibold text-white">Show</button>
      </form>

      <div className="mb-4 grid grid-cols-2 gap-2">
        <div className="rounded-xl border border-zinc-200 bg-white p-3"><div className="text-xs text-zinc-600">Orders (excl. cancelled)</div><div className="text-2xl font-bold">{result.summary.count}</div></div>
        <div className="rounded-xl border border-zinc-200 bg-white p-3"><div className="text-xs text-zinc-600">Sales</div><div className="text-2xl font-bold">{formatPaise(result.summary.salesPaise)}</div></div>
      </div>

      {result.orders.length === 0 ? (
        <p className="rounded-lg border border-dashed border-zinc-300 p-6 text-center text-zinc-600">No orders in this period.</p>
      ) : (
        <ul className="divide-y divide-zinc-200 rounded-lg border border-zinc-200 bg-white">
          {result.orders.map((o) => <OrderRow key={o.id} order={o} />)}
        </ul>
      )}
      <Pagination page={result.page} pageSize={result.pageSize} total={result.total} hrefFor={href} />
    </main>
  );
}
