import { apiHandler, parseJson } from "@/lib/server/errors";
import { requireAdminApi } from "@/lib/server/auth/guard";
import { setAvailability } from "@/lib/server/services/products";
import { revalidateMenu } from "@/lib/server/menu-cache";
import { idParam, type IdCtx } from "@/lib/server/route-helpers";
import { availabilitySchema } from "@/lib/shared/schemas";

export const PATCH = apiHandler<IdCtx>(async (req, ctx) => {
  await requireAdminApi(req);
  const id = idParam((await ctx.params).id);
  const { isAvailable } = await parseJson(req, availabilitySchema);
  const product = await setAvailability(id, isAvailable);
  revalidateMenu();
  return Response.json({ data: product });
});
