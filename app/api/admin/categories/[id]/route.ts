import { apiHandler, parseJson } from "@/lib/server/errors";
import { requireAdminApi } from "@/lib/server/auth/guard";
import { deleteCategory, updateCategory } from "@/lib/server/services/categories";
import { revalidateMenu } from "@/lib/server/menu-cache";
import { idParam, type IdCtx } from "@/lib/server/route-helpers";
import { categoryUpdateSchema } from "@/lib/shared/schemas";

export const PATCH = apiHandler<IdCtx>(async (req, ctx) => {
  await requireAdminApi(req);
  const id = idParam((await ctx.params).id);
  const input = await parseJson(req, categoryUpdateSchema);
  const category = await updateCategory(id, input);
  revalidateMenu();
  return Response.json({ data: category });
});

export const DELETE = apiHandler<IdCtx>(async (req, ctx) => {
  await requireAdminApi(req);
  await deleteCategory(idParam((await ctx.params).id));
  revalidateMenu();
  return Response.json({ data: { ok: true } });
});
