import { apiHandler, parseJson } from "@/lib/server/errors";
import { requireAdminApi } from "@/lib/server/auth/guard";
import { createCategory, listCategories } from "@/lib/server/services/categories";
import { revalidateMenu } from "@/lib/server/menu-cache";
import { categoryCreateSchema } from "@/lib/shared/schemas";

export const dynamic = "force-dynamic";

export const GET = apiHandler(async (req) => {
  await requireAdminApi(req);
  return Response.json({ data: await listCategories() });
});

export const POST = apiHandler(async (req) => {
  await requireAdminApi(req);
  const input = await parseJson(req, categoryCreateSchema);
  const category = await createCategory(input);
  revalidateMenu();
  return Response.json({ data: category }, { status: 201 });
});
