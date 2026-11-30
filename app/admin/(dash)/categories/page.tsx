import { listCategories } from "@/lib/server/services/categories";
import CategoryManager from "./CategoryManager";

export const metadata = { title: "Categories" };

export default async function CategoriesPage() {
  return (
    <main className="mx-auto max-w-2xl p-4">
      <h1 className="mb-4 text-2xl font-semibold">Categories</h1>
      <CategoryManager initial={await listCategories()} />
    </main>
  );
}
