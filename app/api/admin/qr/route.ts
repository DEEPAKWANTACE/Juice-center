import { apiHandler, parseJson } from "@/lib/server/errors";
import { requireAdminApi } from "@/lib/server/auth/guard";
import { createQrCode, listQrCodes } from "@/lib/server/services/qr";
import { qrCreateSchema } from "@/lib/shared/schemas";

export const dynamic = "force-dynamic";

export const GET = apiHandler(async (req) => {
  await requireAdminApi(req);
  return Response.json({ data: await listQrCodes() });
});

/** Adds a location QR (e.g. "Table 1"). The default menu QR always exists. */
export const POST = apiHandler(async (req) => {
  await requireAdminApi(req);
  const qr = await createQrCode(await parseJson(req, qrCreateSchema));
  return Response.json({ data: qr }, { status: 201 });
});
