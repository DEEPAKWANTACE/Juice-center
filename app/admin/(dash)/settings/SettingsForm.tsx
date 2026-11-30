"use client";

import { useState } from "react";
import AcceptingToggle from "@/components/admin/AcceptingToggle";
import { ApiError, apiFetch } from "@/lib/client/api";

export default function SettingsForm({ initial }: { initial: { shopName: string; acceptingOrders: boolean } }) {
  const [name, setName] = useState(initial.shopName);
  const [saved, setSaved] = useState(initial.shopName);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await apiFetch<{ shopName: string }>("/api/admin/settings", { method: "PATCH", body: { shopName: name } });
      setSaved(res.shopName);
      setName(res.shopName);
      setMsg({ ok: true, text: "Saved. Customers will see the new name." });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof ApiError ? (err.fields?.shopName ?? err.message) : "Something went wrong" });
    }
    setBusy(false);
  }

  return (
    <div className="space-y-8">
      <section>
        <h2 className="text-lg font-semibold">Online ordering</h2>
        <p className="mb-3 text-sm text-zinc-600">Turn this off when you are closed or too busy. The menu stays visible, but customers can&apos;t place orders.</p>
        <AcceptingToggle initial={initial.acceptingOrders} />
      </section>

      <form onSubmit={save}>
        <h2 className="text-lg font-semibold">Shop name</h2>
        <p className="mb-2 text-sm text-zinc-600">Shown at the top of the menu.</p>
        <div className="flex gap-2">
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} aria-label="Shop name" className="min-w-0 flex-1 rounded-lg border border-zinc-300 px-3 py-3" />
          <button disabled={busy || !name.trim() || name.trim() === saved} className="rounded-lg bg-orange-600 px-5 py-3 font-semibold text-white disabled:opacity-50">Save</button>
        </div>
        <p role="status" aria-live="polite" className={`mt-2 min-h-5 text-sm ${msg?.ok ? "text-green-700" : "text-red-700"}`}>{msg?.text}</p>
      </form>
    </div>
  );
}
