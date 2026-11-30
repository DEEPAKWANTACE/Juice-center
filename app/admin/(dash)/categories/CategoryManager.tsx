"use client";

import { useState } from "react";
import { apiFetch, ApiError } from "@/lib/client/api";
import type { CategoryDTO } from "@/lib/server/services/categories";

const btn = "rounded-lg border border-zinc-300 px-3 py-2 text-sm disabled:opacity-50";

export default function CategoryManager({ initial }: { initial: CategoryDTO[] }) {
  const [items, setItems] = useState(initial);
  const [name, setName] = useState("");
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Something went wrong");
    }
    setBusy(false);
  }
  const reload = async () => setItems(await apiFetch<CategoryDTO[]>("/api/admin/categories"));

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      await apiFetch("/api/admin/categories", { method: "POST", body: { name } });
      setName("");
      await reload();
    });
  };
  const patch = (id: string, body: object) =>
    run(async () => {
      await apiFetch(`/api/admin/categories/${id}`, { method: "PATCH", body });
      setEditing(null);
      await reload();
    });
  const remove = (c: CategoryDTO) => {
    if (!confirm(`Delete "${c.name}"?`)) return;
    run(async () => {
      await apiFetch(`/api/admin/categories/${c.id}`, { method: "DELETE" });
      await reload();
    });
  };
  // Swap sort positions with the neighbour (re-numbering keeps order stable even with ties)
  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= items.length) return;
    run(async () => {
      const order = items.map((c) => c.id);
      [order[i], order[j]] = [order[j], order[i]];
      await Promise.all(order.map((id, idx) => {
        const cur = items.find((c) => c.id === id)!;
        return cur.sortOrder === idx ? null : apiFetch(`/api/admin/categories/${id}`, { method: "PATCH", body: { sortOrder: idx } });
      }));
      await reload();
    });
  };

  return (
    <div>
      <form onSubmit={add} className="mb-4 flex gap-2">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="New category name"
          maxLength={40}
          aria-label="New category name"
          className="min-w-0 flex-1 rounded-lg border border-zinc-300 px-3 py-3"
        />
        <button disabled={busy || !name.trim()} className="rounded-lg bg-orange-600 px-5 py-3 font-semibold text-white disabled:opacity-50">
          Add
        </button>
      </form>
      <p role="alert" aria-live="polite" className="mb-2 min-h-5 text-sm text-red-600">{error}</p>

      {items.length === 0 ? (
        <p className="rounded-lg border border-dashed border-zinc-300 p-6 text-center text-zinc-600">
          No categories yet. Add your first one above.
        </p>
      ) : (
        <ul className="divide-y divide-zinc-200 rounded-lg border border-zinc-200">
          {items.map((c, i) => (
            <li key={c.id} className="flex flex-wrap items-center gap-2 p-3">
              <div className="flex">
                <button aria-label={`Move ${c.name} up`} disabled={busy || i === 0} onClick={() => move(i, -1)} className="h-11 w-11 leading-none disabled:opacity-30">▲</button>
                <button aria-label={`Move ${c.name} down`} disabled={busy || i === items.length - 1} onClick={() => move(i, 1)} className="h-11 w-11 leading-none disabled:opacity-30">▼</button>
              </div>
              <div className="min-w-0 flex-1">
                {editing?.id === c.id ? (
                  <form onSubmit={(e) => { e.preventDefault(); patch(c.id, { name: editing.name }); }} className="flex gap-2">
                    <input autoFocus value={editing.name} maxLength={40} aria-label="Category name"
                      onChange={(e) => setEditing({ id: c.id, name: e.target.value })}
                      className="min-w-0 flex-1 rounded-lg border border-zinc-300 px-3 py-2" />
                    <button className={btn} disabled={busy || !editing.name.trim()}>Save</button>
                    <button type="button" className={btn} onClick={() => setEditing(null)}>Cancel</button>
                  </form>
                ) : (
                  <>
                    <div className={`font-medium ${c.isActive ? "" : "text-zinc-400 line-through"}`}>{c.name}</div>
                    <div className="text-xs text-zinc-500">
                      {c.productCount} product{c.productCount === 1 ? "" : "s"}{c.isActive ? "" : " · hidden from menu"}
                    </div>
                  </>
                )}
              </div>
              {editing?.id !== c.id && (
                <div className="flex gap-2">
                  <button className={btn} disabled={busy} onClick={() => patch(c.id, { isActive: !c.isActive })}>
                    {c.isActive ? "Hide" : "Show"}
                  </button>
                  <button className={btn} disabled={busy} onClick={() => setEditing({ id: c.id, name: c.name })}>Rename</button>
                  <button className={`${btn} text-red-700`} disabled={busy} onClick={() => remove(c)}>Delete</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
