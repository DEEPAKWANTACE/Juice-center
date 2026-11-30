import { db } from "../db";
import { AppError } from "../errors";
import { hashPassword, verifyPassword } from "../auth/password";
import { assertUnder, clearKey, hit, recordFailure } from "../rate-limit";

const WINDOW = 15 * 60 * 1000;
const MAX_FAILS_PER_IP_EMAIL = 5; // a person mistyping: locked out only on their own connection
const MAX_FAILS_PER_EMAIL = 40; // distributed guessing across many IPs still hits a ceiling
const MAX_ATTEMPTS_PER_IP = 30;

// Verified against when the email is unknown so response time doesn't reveal valid emails
const dummyHash = hashPassword("dummy-password-for-timing");

export async function authenticate(email: string, password: string, ip: string) {
  const pairKey = `login-fail:${ip}|${email}`;
  const emailKey = `login-fail-email:${email}`;
  hit(`login-ip:${ip}`, MAX_ATTEMPTS_PER_IP, WINDOW);
  assertUnder(pairKey, MAX_FAILS_PER_IP_EMAIL, WINDOW);
  assertUnder(emailKey, MAX_FAILS_PER_EMAIL, WINDOW);

  const user = await db.user.findUnique({ where: { email } });
  const ok = await verifyPassword(password, user?.passwordHash ?? (await dummyHash));
  if (!user || !user.isActive || !ok) {
    recordFailure(pairKey, WINDOW);
    recordFailure(emailKey, WINDOW);
    throw new AppError("UNAUTHENTICATED", "Invalid email or password");
  }
  clearKey(pairKey);
  await db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  return { id: user.id, email: user.email, name: user.name };
}
