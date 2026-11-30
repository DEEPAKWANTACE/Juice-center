import { db } from "../db";
import { hashPassword } from "../auth/password";

export const MIN_PASSWORD_LENGTH = 10;

export type EnsureAdminResult = "created" | "password-reset" | "exists";

/**
 * Creates an admin user, or (with `resetPassword`) sets a new password for an existing one.
 * Existing accounts are never modified unless `resetPassword` is explicitly requested.
 */
export async function ensureAdmin(
  emailRaw: string,
  password: string,
  opts: { resetPassword?: boolean } = {},
): Promise<EnsureAdminResult> {
  const email = emailRaw.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Admin email is not a valid email address");
  if (password.length < MIN_PASSWORD_LENGTH) throw new Error(`Admin password must be at least ${MIN_PASSWORD_LENGTH} characters`);

  const existing = await db.user.findUnique({ where: { email } });
  if (existing) {
    if (!opts.resetPassword) return "exists";
    await db.user.update({ where: { id: existing.id }, data: { passwordHash: await hashPassword(password), isActive: true } });
    return "password-reset";
  }
  await db.user.create({ data: { email, name: "Admin", passwordHash: await hashPassword(password) } });
  return "created";
}
