import { apiHandler, parseJson } from "@/lib/server/errors";
import { requireAdminApi } from "@/lib/server/auth/guard";
import { deleteProduct, updateProduct } from "@/lib/server/services/products";
import { revalidateMenu } from "@/lib/server/menu-cache";
import { idParam, type IdCtx } from "@/lib/server/route-helpers";
import { productUpdateSchema } from "@/lib/shared/schemas";

export const PATCH = apiHandler<IdCtx>(async (req, ctx) => {
  await requireAdminApi(req);
  const id = idParam((await ctx.params).id);
  const product = await updateProduct(id, await parseJson(req, productUpdateSchema));
  revalidateMenu();
  return Response.json({ data: product });
});

export const DELETE = apiHandler<IdCtx>(async (req, ctx) => {
  await requireAdminApi(req);
  await deleteProduct(idParam((await ctx.params).id));
  revalidateMenu();
  return Response.json({ data: { ok: true } });
});
