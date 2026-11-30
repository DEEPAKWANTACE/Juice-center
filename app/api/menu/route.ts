import { apiHandler } from "@/lib/server/errors";
import { getMenu } from "@/lib/server/services/menu";

export const dynamic = "force-dynamic";

export const GET = apiHandler(async () => {
  return Response.json(
    { data: await getMenu() },
    { headers: { "Cache-Control": "public, s-maxage=30, stale-while-revalidate=120" } },
  );
});
