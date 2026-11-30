import { apiHandler, parseJson } from "@/lib/server/errors";
import { assertSameOrigin } from "@/lib/server/auth/guard";
import { sessionCookie, signSession } from "@/lib/server/auth/session";
import { authenticate } from "@/lib/server/services/auth";
import { clientIp } from "@/lib/server/rate-limit";
import { loginSchema } from "@/lib/shared/schemas";

export const POST = apiHandler(async (req) => {
  assertSameOrigin(req);
  const { email, password } = await parseJson(req, loginSchema, 4 * 1024);
  const user = await authenticate(email, password, clientIp(req));
  const token = await signSession(user.id);
  return Response.json({ data: { user } }, { headers: { "Set-Cookie": sessionCookie(token) } });
});
