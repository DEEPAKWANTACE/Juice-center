/**
 * Create an admin, or reset an admin's password.
 *   ADMIN_EMAIL=owner@shop.com ADMIN_PASSWORD='a long passphrase' npm run admin:create
 *   ... npm run admin:create -- --reset        (set a new password for an existing admin)
 * Credentials come from the environment so they never end up in shell history or logs.
 */
import { db } from "../lib/server/db";
import { ensureAdmin } from "../lib/server/services/admin-user";

async function main() {
  const email = process.env.ADMIN_EMAIL;
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password) throw new Error("Set ADMIN_EMAIL and ADMIN_PASSWORD in the environment");
  const result = await ensureAdmin(email, password, { resetPassword: process.argv.includes("--reset") });
  const msg = {
    created: `Admin ${email} created.`,
    "password-reset": `Password updated for ${email}.`,
    exists: `Admin ${email} already exists. Nothing changed. Use --reset to set a new password.`,
  }[result];
  console.log(msg);
}

main().catch((e) => { console.error(`Error: ${e instanceof Error ? e.message : e}`); process.exit(1); }).finally(() => db.$disconnect());
