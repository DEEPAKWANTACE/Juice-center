import { db } from "../db";
import { imageUrl } from "../storage";
import { getCachedMenu } from "../menu-cache";
import { getShopSettings } from "./settings";

export type MenuProduct = {
  id: string;
  name: string;
  description: string | null;
  pricePaise: number;
  imageUrl: string | null;
  isAvailable: boolean;
};
export type MenuCategory = { id: string; name: string; products: MenuProduct[] };
export type Menu = {
  shop: { name: string; acceptingOrders: boolean };
  categories: MenuCategory[];
};

/** Uncached read, used by tests and as the source for the cached version. */
export async function loadMenu(): Promise<Menu> {
  const [shop, categories] = await Promise.all([
    getShopSettings(),
    db.category.findMany({
      where: { deletedAt: null, isActive: true },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      select: {
        id: true,
        name: true,
        products: {
          where: { deletedAt: null },
          orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
          select: { id: true, name: true, description: true, pricePaise: true, imagePath: true, isAvailable: true },
        },
      },
    }),
  ]);
  return {
    shop: { name: shop.shopName, acceptingOrders: shop.acceptingOrders },
    // A category with no products is just noise for customers
    categories: categories
      .filter((c) => c.products.length > 0)
      .map((c) => ({
        id: c.id,
        name: c.name,
        products: c.products.map((p) => ({
          id: p.id, name: p.name, description: p.description, pricePaise: p.pricePaise,
          imageUrl: imageUrl(p.imagePath), isAvailable: p.isAvailable,
        })),
      })),
  };
}

/** Short-lived in-memory cache; admin changes invalidate it immediately (see menu-cache.ts). */
export const getMenu = (): Promise<Menu> => getCachedMenu(loadMenu);
