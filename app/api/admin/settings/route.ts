import { apiHandler, parseJson } from "@/lib/server/errors";
import { requireAdminApi } from "@/lib/server/auth/guard";
import { revalidateMenu } from "@/lib/server/menu-cache";
import { getShopSettings, updateShopSettings } from "@/lib/server/services/settings";
import { settingsUpdateSchema } from "@/lib/shared/schemas";

export const dynamic = "force-dynamic";

export const GET = apiHandler(async (req) => {
  await requireAdminApi(req);
  return Response.json({ data: await getShopSettings() });
});

export const PATCH = apiHandler(async (req) => {
  await requireAdminApi(req);
  const data = await updateShopSettings(await parseJson(req, settingsUpdateSchema));
  revalidateMenu(); // the public menu and cart read these values
  return Response.json({ data });
});
