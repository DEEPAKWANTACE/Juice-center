import { listCategories } from "@/lib/server/services/categories";
import { listProducts } from "@/lib/server/services/products";
import ProductManager from "./ProductManager";

export const metadata = { title: "Products" };

export default async function ProductsPage() {
  const [products, categories] = await Promise.all([listProducts(), listCategories()]);
  return (
    <main className="mx-auto max-w-3xl p-4">
      <h1 className="mb-4 text-2xl font-semibold">Products</h1>
      <ProductManager initial={products} categories={categories.map((c) => ({ id: c.id, name: c.name }))} />
    </main>
  );
}
