/**
 * Runs on every production start (after migrations). If, and only if, there are no users yet and
 * ADMIN_EMAIL / ADMIN_PASSWORD are set, creates the first admin so a fresh deployment is usable
 * immediately. It never touches an existing account and never adds demo data.
 */
import { db } from "../lib/server/db";
import { ensureAdmin } from "../lib/server/services/admin-user";

async function main() {
  if ((await db.user.count()) > 0) return console.log("bootstrap: users exist, nothing to do");
  const { ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
  if (!ADMIN_EMAIL || !ADMIN_PASSWORD) {
    return console.warn("bootstrap: no users yet and ADMIN_EMAIL/ADMIN_PASSWORD are not set. Nobody will be able to log in until you run `npm run admin:create`.");
  }
  await ensureAdmin(ADMIN_EMAIL, ADMIN_PASSWORD);
  console.log(`bootstrap: created first admin ${ADMIN_EMAIL}`);
}

main().catch((e) => { console.error(`bootstrap failed: ${e instanceof Error ? e.message : e}`); process.exit(1); }).finally(() => db.$disconnect());
