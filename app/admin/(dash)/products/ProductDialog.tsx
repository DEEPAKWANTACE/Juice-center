"use client";

import { useState } from "react";
import { ApiError, apiFetch, uploadImage } from "@/lib/client/api";
import { parseRupees } from "@/lib/shared/money";
import type { ProductDTO } from "@/lib/server/services/products";

const field = "mt-1 w-full rounded-lg border border-zinc-300 px-3 py-3 text-base";

export default function ProductDialog(props: {
  product?: ProductDTO;
  categories: { id: string; name: string }[];
  onClose: () => void;
  onSaved: () => void | Promise<void>;
}) {
  const { product, categories } = props;
  const [name, setName] = useState(product?.name ?? "");
  const [categoryId, setCategoryId] = useState(product?.categoryId ?? categories[0]?.id ?? "");
  const [price, setPrice] = useState(product ? String(product.pricePaise / 100) : "");
  const [description, setDescription] = useState(product?.description ?? "");
  const [isAvailable, setIsAvailable] = useState(product?.isAvailable ?? true);
  const [image, setImage] = useState<{ id: string | null; url: string | null }>({
    id: product?.imageId ?? null,
    url: product?.imageUrl ?? null,
  });
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});

  async function onFile(file: File | undefined) {
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const up = await uploadImage(file);
      setImage({ id: up.imageId, url: up.url });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Upload failed");
    }
    setUploading(false);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (saving || uploading) return;
    const pricePaise = parseRupees(price);
    if (pricePaise === null || pricePaise > 1_000_000) {
      setFields({ price: "Enter a price like 80 or 99.50 (max ₹10,000)" });
      return;
    }
    setSaving(true);
    setError(null);
    setFields({});
    const body = { categoryId, name, description, pricePaise, imageId: image.id, isAvailable };
    try {
      if (product) await apiFetch(`/api/admin/products/${product.id}`, { method: "PATCH", body });
      else await apiFetch("/api/admin/products", { method: "POST", body });
      await props.onSaved();
      return;
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        setFields(err.fields ?? {});
      } else setError("Something went wrong");
    }
    setSaving(false);
  }

  return (
    <div role="dialog" aria-modal="true" aria-label={product ? "Edit product" : "Add product"}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center">
      <form onSubmit={submit} className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-5 sm:rounded-2xl">
        <h2 className="mb-4 text-xl font-semibold">{product ? "Edit product" : "Add product"}</h2>

        <label className="block text-sm font-medium">Name
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required className={field} />
          {fields.name && <span className="text-sm text-red-600">{fields.name}</span>}
        </label>

        <div className="mt-3 grid grid-cols-2 gap-3">
          <label className="block text-sm font-medium">Category
            <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className={field}>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <label className="block text-sm font-medium">Price (₹)
            <input value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" required className={field} />
            {fields.price && <span className="text-sm text-red-600">{fields.price}</span>}
          </label>
        </div>

        <label className="mt-3 block text-sm font-medium">Description (optional)
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={200} rows={2} className={field} />
        </label>

        <div className="mt-3">
          <span className="text-sm font-medium">Photo</span>
          <div className="mt-1 flex items-center gap-3">
            {image.url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={image.url} alt="Product preview" width={72} height={72} className="h-18 w-18 rounded-lg object-cover" />
            ) : (
              <div aria-hidden className="h-[72px] w-[72px] rounded-lg bg-zinc-100" />
            )}
            <div className="flex flex-col gap-1 text-sm">
              <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => onFile(e.target.files?.[0])} aria-label="Upload photo" />
              {uploading && <span className="text-zinc-600">Uploading…</span>}
              {image.id && !uploading && (
                <button type="button" onClick={() => setImage({ id: null, url: null })} className="self-start text-red-700 underline">Remove photo</button>
              )}
            </div>
          </div>
        </div>

        <label className="mt-4 flex min-h-11 items-center gap-2 text-sm font-medium">
          <input type="checkbox" checked={isAvailable} onChange={(e) => setIsAvailable(e.target.checked)} className="h-5 w-5 accent-green-600" />
          Available today
        </label>

        <p role="alert" aria-live="polite" className="mt-3 min-h-5 text-sm text-red-600">{error}</p>
        <div className="mt-2 flex justify-end gap-2">
          <button type="button" onClick={props.onClose} className="rounded-lg border border-zinc-300 px-4 py-3">Cancel</button>
          <button disabled={saving || uploading} className="rounded-lg bg-orange-600 px-5 py-3 font-semibold text-white disabled:opacity-50">
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
      </form>
    </div>
  );
}
