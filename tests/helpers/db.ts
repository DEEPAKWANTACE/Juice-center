import { PrismaClient } from "@prisma/client";

export function testDb(): PrismaClient {
  const url = process.env.TEST_DATABASE_URL;
  if (!url || !/_test\b/.test(url)) {
    throw new Error("TEST_DATABASE_URL (a *_test database) is required for DB tests");
  }
  return new PrismaClient({ datasourceUrl: url });
}

export async function resetDb(db: PrismaClient) {
  await db.$executeRawUnsafe(
    `TRUNCATE order_items, orders, order_counters, products, categories, qr_codes, settings, users RESTART IDENTITY CASCADE`,
  );
}
