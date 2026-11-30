import { execFileSync, execSync } from "node:child_process";
import { E2E_DATABASE_URL, E2E_ENV } from "../../playwright.config";

/** Creates the dedicated e2e database if needed, migrates it, and loads fresh demo data. */
export default function globalSetup() {
  const url = new URL(E2E_DATABASE_URL);
  const dbName = url.pathname.slice(1);
  const adminUrl = new URL(E2E_DATABASE_URL);
  adminUrl.pathname = "/postgres";
  adminUrl.search = "";

  const exists = execFileSync("psql", [adminUrl.toString(), "-Atc", `select 1 from pg_database where datname='${dbName}'`]).toString().trim();
  if (!exists) execFileSync("psql", [adminUrl.toString(), "-c", `CREATE DATABASE "${dbName}"`], { stdio: "ignore" });

  const env = { ...process.env, ...E2E_ENV };
  execSync("npx prisma migrate deploy", { env, stdio: "ignore" });
  execFileSync(
    "psql",
    [E2E_DATABASE_URL.replace(/\?.*$/, ""), "-c", "TRUNCATE order_items, orders, order_counters, products, categories, qr_codes, settings, users RESTART IDENTITY CASCADE"],
    { stdio: "ignore" },
  );
  execSync("npx tsx prisma/seed.ts", { env, stdio: "ignore" });
}
