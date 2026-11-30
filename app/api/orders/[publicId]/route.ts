import { AppError, apiHandler } from "@/lib/server/errors";
import { getOrderByPublicId } from "@/lib/server/services/orders";
import { publicIdSchema } from "@/lib/shared/schemas";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ publicId: string }> };

/** Public read-only status for the confirmation page. Holds no personal data; id is 128-bit random. */
export const GET = apiHandler<Ctx>(async (_req, ctx) => {
  const parsed = publicIdSchema.safeParse((await ctx.params).publicId);
  const order = parsed.success ? await getOrderByPublicId(parsed.data) : null;
  if (!order) throw new AppError("NOT_FOUND", "Order not found");
  return Response.json({ data: order }, { headers: { "Cache-Control": "no-store" } });
});
