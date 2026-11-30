import { z } from "zod";
import { apiHandler, parseJson } from "@/lib/server/errors";
import { requireAdminApi } from "@/lib/server/auth/guard";
import { createProduct, listProducts } from "@/lib/server/services/products";
import { revalidateMenu } from "@/lib/server/menu-cache";
import { productCreateSchema } from "@/lib/shared/schemas";

export const dynamic = "force-dynamic";

const querySchema = z.object({
  categoryId: z.uuid().optional(),
  q: z.string().trim().max(60).optional(),
});

export const GET = apiHandler(async (req) => {
  await requireAdminApi(req);
  const sp = Object.fromEntries(new URL(req.url).searchParams);
  return Response.json({ data: await listProducts(querySchema.parse(sp)) });
});

export const POST = apiHandler(async (req) => {
  await requireAdminApi(req);
  const product = await createProduct(await parseJson(req, productCreateSchema));
  revalidateMenu();
  return Response.json({ data: product }, { status: 201 });
});
