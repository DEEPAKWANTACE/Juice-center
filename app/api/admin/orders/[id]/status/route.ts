import { apiHandler, parseJson } from "@/lib/server/errors";
import { requireAdminApi } from "@/lib/server/auth/guard";
import { updateOrderStatus } from "@/lib/server/services/admin-orders";
import { idParam, type IdCtx } from "@/lib/server/route-helpers";
import { orderStatusUpdateSchema } from "@/lib/shared/schemas";

export const PATCH = apiHandler<IdCtx>(async (req, ctx) => {
  await requireAdminApi(req);
  const id = idParam((await ctx.params).id);
  const { status } = await parseJson(req, orderStatusUpdateSchema);
  return Response.json({ data: await updateOrderStatus(id, status) });
});
