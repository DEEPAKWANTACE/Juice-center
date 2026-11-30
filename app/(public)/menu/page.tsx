import type { Metadata } from "next";
import { getMenu } from "@/lib/server/services/menu";
import CategoryBar from "@/components/menu/CategoryBar";
import ProductCard from "@/components/menu/ProductCard";
import CartButton from "@/components/cart/CartButton";
import CartBar from "@/components/cart/CartBar";
import QrCapture from "@/components/menu/QrCapture";

// Rendered per request, but the data comes from the tagged cache (see getMenu)
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { shop } = await getMenu();
  return { title: `${shop.name} · Menu`, description: `Menu and prices at ${shop.name}` };
}

export default async function MenuPage() {
  const { shop, categories } = await getMenu();
  return (
    <div className="min-h-screen bg-orange-50/40">
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-orange-100 bg-white px-4 py-3">
        <h1 className="truncate text-lg font-bold">{shop.name}</h1>
        <CartButton />
      </header>

      {categories.length === 0 ? (
        <main className="mx-auto max-w-xl p-8 text-center text-zinc-600">
          <p className="text-lg font-medium text-zinc-800">Our menu is being updated.</p>
          <p className="mt-1">Please ask our staff, they&apos;ll be happy to help.</p>
        </main>
      ) : (
        <>
          <CategoryBar categories={categories.map((c) => ({ id: c.id, name: c.name }))} />
          <main className="mx-auto max-w-2xl px-4 pb-28">
            {categories.map((c, ci) => (
              <section key={c.id} id={`cat-${c.id}`} aria-labelledby={`h-${c.id}`} className="scroll-mt-28 pt-5">
                <h2 id={`h-${c.id}`} className="text-xl font-bold">{c.name}</h2>
                <ul className="divide-y divide-orange-100">
                  {c.products.map((p, pi) => (
                    <ProductCard key={p.id} product={p} priority={ci === 0 && pi < 3} />
                  ))}
                </ul>
              </section>
            ))}
          </main>
        </>
      )}
      <CartBar />
      <QrCapture />
    </div>
  );
}
