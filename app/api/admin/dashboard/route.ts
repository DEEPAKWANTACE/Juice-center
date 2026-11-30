import { apiHandler } from "@/lib/server/errors";
import { requireAdminApi } from "@/lib/server/auth/guard";
import { getDashboard, listActiveOrders } from "@/lib/server/services/admin-orders";

export const dynamic = "force-dynamic";

export const GET = apiHandler(async (req) => {
  await requireAdminApi(req);
  const [dashboard, active] = await Promise.all([getDashboard(), listActiveOrders()]);
  return Response.json({ data: { ...dashboard, activeOrders: active } }, { headers: { "Cache-Control": "no-store" } });
});
