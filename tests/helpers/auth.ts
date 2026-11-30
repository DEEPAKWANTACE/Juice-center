import { hashPassword } from "@/lib/server/auth/password";
import { SESSION_COOKIE, signSession } from "@/lib/server/auth/session";
import type { PrismaClient } from "@prisma/client";

/** Creates an admin and returns a ready-to-use Cookie header value. */
export async function adminCookie(db: PrismaClient, email = "staff@shop.test") {
  const user = await db.user.create({ data: { email, name: "Staff", passwordHash: await hashPassword("x-long-password") } });
  return `${SESSION_COOKIE}=${await signSession(user.id)}`;
}

export const idCtx = (id: string) => ({ params: Promise.resolve({ id }) });
