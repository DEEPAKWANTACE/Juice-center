import { apiHandler } from "@/lib/server/errors";
import { requireAdminApi } from "@/lib/server/auth/guard";
import { getAdminOrder } from "@/lib/server/services/admin-orders";
import { idParam, type IdCtx } from "@/lib/server/route-helpers";

export const dynamic = "force-dynamic";

export const GET = apiHandler<IdCtx>(async (req, ctx) => {
  await requireAdminApi(req);
  return Response.json({ data: await getAdminOrder(idParam((await ctx.params).id)) }, { headers: { "Cache-Control": "no-store" } });
});
