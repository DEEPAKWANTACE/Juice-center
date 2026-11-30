import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "../db";
import { getEnv } from "../env";
import { AppError } from "../errors";
import { SESSION_COOKIE, readCookie, verifySession } from "./session";

export type AdminUser = { id: string; email: string; name: string };

async function userFromToken(token: string | undefined): Promise<AdminUser | null> {
  const id = await verifySession(token);
  if (!id) return null;
  const user = await db.user.findUnique({
    where: { id },
    select: { id: true, email: true, name: true, isActive: true },
  });
  // Re-checked on every request so deactivating a user takes effect immediately
  if (!user || !user.isActive) return null;
  return { id: user.id, email: user.email, name: user.name };
}

const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/** CSRF defence in depth (on top of SameSite=Lax): Origin must match our host. */
export function assertSameOrigin(req: Request): void {
  if (!MUTATING.has(req.method)) return;
  const origin = req.headers.get("origin");
  const allowed = new Set([new URL(getEnv().PUBLIC_BASE_URL).origin, new URL(req.url).origin]);
  if (!origin || !allowed.has(origin)) throw new AppError("BAD_ORIGIN", "Request origin not allowed");
}

/** For admin route handlers. Throws 403 BAD_ORIGIN / 401 UNAUTHENTICATED. */
export async function requireAdminApi(req: Request): Promise<AdminUser> {
  assertSameOrigin(req);
  const user = await userFromToken(readCookie(req.headers.get("cookie"), SESSION_COOKIE));
  if (!user) throw new AppError("UNAUTHENTICATED", "Please log in");
  return user;
}

/** For admin pages/layouts. Redirects to the login page. Memoised per request. */
export const getAdminUser = cache(async (): Promise<AdminUser | null> => {
  const store = await cookies();
  return userFromToken(store.get(SESSION_COOKIE)?.value);
});

export async function requireAdminPage(): Promise<AdminUser> {
  const user = await getAdminUser();
  if (!user) redirect("/admin/login");
  return user;
}
