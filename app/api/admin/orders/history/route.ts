import { apiHandler } from "@/lib/server/errors";
import { requireAdminApi } from "@/lib/server/auth/guard";
import { getHistory } from "@/lib/server/services/admin-orders";
import { historyQuery } from "@/lib/shared/admin-queries";

export const dynamic = "force-dynamic";

export const GET = apiHandler(async (req) => {
  await requireAdminApi(req);
  const q = historyQuery.parse(Object.fromEntries(new URL(req.url).searchParams));
  const data = await getHistory({ statuses: q.status, from: q.from, to: q.to, page: q.page, pageSize: q.pageSize });
  return Response.json({ data }, { headers: { "Cache-Control": "no-store" } });
});
