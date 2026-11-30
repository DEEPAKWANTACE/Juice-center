import { db } from "../db";

export type ShopSettings = { shopName: string; acceptingOrders: boolean };

const DEFAULTS: ShopSettings = { shopName: "Our Menu", acceptingOrders: true };

export async function getShopSettings(): Promise<ShopSettings> {
  const rows = await db.setting.findMany({ where: { key: { in: ["shop_name", "accepting_orders"] } } });
  const map = new Map(rows.map((r) => [r.key, r.value]));
  const name = map.get("shop_name");
  const accepting = map.get("accepting_orders");
  return {
    shopName: typeof name === "string" && name.trim() ? name : DEFAULTS.shopName,
    acceptingOrders: typeof accepting === "boolean" ? accepting : DEFAULTS.acceptingOrders,
  };
}

import type { z } from "zod";
import type { settingsUpdateSchema } from "@/lib/shared/schemas";

/** Writes only the keys provided. Callers must revalidateMenu() afterwards. */
export async function updateShopSettings(input: z.infer<typeof settingsUpdateSchema>): Promise<ShopSettings> {
  const writes: [string, string | boolean][] = [];
  if (input.shopName !== undefined) writes.push(["shop_name", input.shopName]);
  if (input.acceptingOrders !== undefined) writes.push(["accepting_orders", input.acceptingOrders]);
  await db.$transaction(
    writes.map(([key, value]) => db.setting.upsert({ where: { key }, update: { value }, create: { key, value } })),
  );
  return getShopSettings();
}
