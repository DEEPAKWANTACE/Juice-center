import { AppError, apiHandler } from "@/lib/server/errors";
import { requireAdminApi } from "@/lib/server/auth/guard";
import { renderQr } from "@/lib/server/services/qr";
import { qrCodeSlug, qrImageQuery } from "@/lib/shared/schemas";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ code: string }> };

export const GET = apiHandler<Ctx>(async (req, ctx) => {
  await requireAdminApi(req);
  const code = qrCodeSlug.safeParse((await ctx.params).code);
  if (!code.success) throw new AppError("NOT_FOUND", "QR code not found");
  const q = qrImageQuery.parse(Object.fromEntries(new URL(req.url).searchParams));

  const img = await renderQr(code.data, q.format, q.size);
  const headers: Record<string, string> = {
    "Content-Type": img.contentType,
    "Cache-Control": "private, max-age=60",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'",
  };
  if (q.download === "1") headers["Content-Disposition"] = `attachment; filename="menu-qr-${code.data}.${img.ext}"`;
  return new Response(typeof img.body === "string" ? img.body : new Uint8Array(img.body), { headers });
});
