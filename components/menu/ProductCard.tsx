import { formatPaise } from "@/lib/shared/money";
import type { MenuProduct } from "@/lib/server/services/menu";
import ProductImage from "./ProductImage";
import AddControl from "@/components/cart/AddControl";

export default function ProductCard({ product, priority }: { product: MenuProduct; priority?: boolean }) {
  const sold = !product.isAvailable;
  return (
    <li className={`flex gap-3 py-4 ${sold ? "opacity-60" : ""}`}>
      <ProductImage src={product.imageUrl} name={product.name} priority={priority} />
      <div className="flex min-w-0 flex-1 flex-col">
        <h3 className="font-semibold leading-snug">{product.name}</h3>
        {product.description && <p className="mt-0.5 line-clamp-2 text-sm text-zinc-600">{product.description}</p>}
        <div className="mt-auto flex items-center justify-between gap-2 pt-2">
          <span className="text-lg font-bold">{formatPaise(product.pricePaise)}</span>
          {sold ? (
            <span className="rounded-full bg-zinc-200 px-3 py-1 text-xs font-semibold text-zinc-700">Sold out</span>
          ) : (
            <AddControl product={{ id: product.id, name: product.name, pricePaise: product.pricePaise, imageUrl: product.imageUrl }} />
          )}
        </div>
      </div>
    </li>
  );
}
