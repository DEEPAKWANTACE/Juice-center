"use client";

import { useMemo, useState } from "react";
import { ApiError, apiFetch } from "@/lib/client/api";
import { formatPaise } from "@/lib/shared/money";
import type { ProductDTO } from "@/lib/server/services/products";
import ProductDialog from "./ProductDialog";

type Cat = { id: string; name: string };
const btn = "rounded-lg border border-zinc-300 px-3 py-2 text-sm disabled:opacity-50";

export default function ProductManager({ initial, categories }: { initial: ProductDTO[]; categories: Cat[] }) {
  const [items, setItems] = useState(initial);
  const [query, setQuery] = useState("");
  const [dialog, setDialog] = useState<{ product?: ProductDTO } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = async () => setItems(await apiFetch<ProductDTO[]>("/api/admin/products"));

  async function toggle(p: ProductDTO) {
    setError(null);
    const next = !p.isAvailable;
    setItems((cur) => cur.map((x) => (x.id === p.id ? { ...x, isAvailable: next } : x))); // optimistic
    try {
      await apiFetch(`/api/admin/products/${p.id}/availability`, { method: "PATCH", body: { isAvailable: next } });
    } catch (e) {
      setItems((cur) => cur.map((x) => (x.id === p.id ? { ...x, isAvailable: p.isAvailable } : x))); // roll back
      setError(e instanceof ApiError ? e.message : "Could not update availability");
    }
  }

  async function remove(p: ProductDTO) {
    if (!confirm(`Delete "${p.name}"? Past orders are not affected.`)) return;
    setError(null);
    try {
      await apiFetch(`/api/admin/products/${p.id}`, { method: "DELETE" });
      await reload();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not delete");
    }
  }

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const map = new Map<string, ProductDTO[]>();
    for (const p of items) {
      if (q && !p.name.toLowerCase().includes(q)) continue;
      map.set(p.categoryName, [...(map.get(p.categoryName) ?? []), p]);
    }
    return [...map.entries()];
  }, [items, query]);

  return (
    <div>
      <div className="mb-3 flex gap-2">
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search products" aria-label="Search products"
          className="min-w-0 flex-1 rounded-lg border border-zinc-300 px-3 py-3" />
        <button disabled={categories.length === 0} onClick={() => setDialog({})}
          className="rounded-lg bg-orange-600 px-5 py-3 font-semibold text-white disabled:opacity-50">
          Add product
        </button>
      </div>
      {categories.length === 0 && (
        <p className="mb-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Create a category first, then add products to it.</p>
      )}
      <p role="alert" aria-live="polite" className="mb-2 min-h-5 text-sm text-red-600">{error}</p>

      {groups.length === 0 ? (
        <p className="rounded-lg border border-dashed border-zinc-300 p-6 text-center text-zinc-600">
          {query ? "No products match your search." : "No products yet."}
        </p>
      ) : (
        groups.map(([cat, list]) => (
          <section key={cat} className="mb-5">
            <h2 className="mb-1 text-sm font-semibold uppercase tracking-wide text-zinc-500">{cat}</h2>
            <ul className="divide-y divide-zinc-200 rounded-lg border border-zinc-200">
              {list.map((p) => (
                <li key={p.id} className="flex items-center gap-3 p-3">
                  {p.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={p.imageUrl} alt="" width={48} height={48} loading="lazy" className="h-12 w-12 rounded-lg object-cover" />
                  ) : (
                    <div aria-hidden className="h-12 w-12 rounded-lg bg-zinc-100" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{p.name}</div>
                    <div className="text-sm text-zinc-600">{formatPaise(p.pricePaise)}</div>
                  </div>
                  <label className="flex min-h-11 items-center gap-2 text-sm">
                    <input type="checkbox" role="switch" checked={p.isAvailable} onChange={() => toggle(p)}
                      aria-label={`${p.name} available`} className="h-6 w-11 accent-green-600" />
                    <span className={p.isAvailable ? "text-green-700" : "text-zinc-500"}>{p.isAvailable ? "Available" : "Sold out"}</span>
                  </label>
                  <button className={btn} onClick={() => setDialog({ product: p })}>Edit</button>
                  <button className={`${btn} text-red-700`} onClick={() => remove(p)}>Delete</button>
                </li>
              ))}
            </ul>
          </section>
        ))
      )}

      {dialog && (
        <ProductDialog
          product={dialog.product}
          categories={categories}
          onClose={() => setDialog(null)}
          onSaved={async () => { setDialog(null); await reload(); }}
        />
      )}
    </div>
  );
}
