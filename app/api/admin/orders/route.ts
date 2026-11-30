import { apiHandler } from "@/lib/server/errors";
import { requireAdminApi } from "@/lib/server/auth/guard";
import { listOrders } from "@/lib/server/services/admin-orders";
import { orderListQuery } from "@/lib/shared/admin-queries";

export const dynamic = "force-dynamic";

export const GET = apiHandler(async (req) => {
  await requireAdminApi(req);
  const q = orderListQuery.parse(Object.fromEntries(new URL(req.url).searchParams));
  const data = await listOrders({
    statuses: q.status, date: q.date, updatedSince: q.since ? new Date(q.since) : undefined, page: q.page, pageSize: q.pageSize,
  });
  return Response.json({ data }, { headers: { "Cache-Control": "no-store" } });
});
