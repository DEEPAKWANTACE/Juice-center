import { apiHandler } from "@/lib/server/errors";
import { assertSameOrigin } from "@/lib/server/auth/guard";
import { clearedSessionCookie } from "@/lib/server/auth/session";

export const POST = apiHandler(async (req) => {
  assertSameOrigin(req);
  return Response.json({ data: { ok: true } }, { headers: { "Set-Cookie": clearedSessionCookie() } });
});
