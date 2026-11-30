"use client";

import { useState } from "react";
import { ApiError, apiFetch } from "@/lib/client/api";
import type { QrDTO } from "@/lib/server/services/qr";

const SIZES = [
  { px: 512, label: "Small (5 cm sticker)" },
  { px: 1024, label: "Medium (table card)" },
  { px: 2048, label: "Large (poster)" },
];

export default function QrManager({ initial, warning }: { initial: QrDTO[]; warning: string | null }) {
  const [codes, setCodes] = useState(initial);
  const [size, setSize] = useState(1024);
  const [label, setLabel] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !label.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const created = await apiFetch<QrDTO>("/api/admin/qr", { method: "POST", body: { label } });
      setCodes((c) => [...c, created]);
      setLabel("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong");
    }
    setBusy(false);
  }

  async function copy(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(url);
      setTimeout(() => setCopied(null), 2000);
    } catch { /* clipboard blocked: the URL is visible to copy by hand */ }
  }

  const dl = "inline-flex min-h-11 items-center rounded-lg border border-zinc-300 px-4 text-sm font-medium";
  return (
    <main className="mx-auto max-w-3xl p-4">
      <h1 className="mb-1 text-2xl font-semibold">QR codes</h1>
      <p className="mb-4 text-zinc-600">Print these and place them around your shop. Customers scan with their phone camera to open the menu.</p>

      {warning && <p role="alert" className="mb-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{warning}</p>}

      <label className="mb-4 block text-sm font-medium">Download size
        <select value={size} onChange={(e) => setSize(Number(e.target.value))} className="ml-2 rounded-lg border border-zinc-300 px-3 py-2">
          {SIZES.map((s) => <option key={s.px} value={s.px}>{s.label}</option>)}
        </select>
      </label>

      <ul className="space-y-4">
        {codes.map((c) => (
          <li key={c.code} className="flex flex-col gap-4 rounded-2xl border border-zinc-200 bg-white p-4 sm:flex-row">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/api/admin/qr/${c.code}?format=png&size=512`} alt={`QR code for ${c.label}`} width={176} height={176} className="h-44 w-44 shrink-0 rounded-lg border border-zinc-200" />
            <div className="min-w-0 flex-1">
              <h2 className="text-lg font-semibold">{c.label}</h2>
              <p className="mt-1 break-all text-sm text-zinc-600">{c.url}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <a className={dl} href={`/api/admin/qr/${c.code}?format=png&size=${size}&download=1`}>Download PNG</a>
                <a className={dl} href={`/api/admin/qr/${c.code}?format=svg&download=1`}>Download SVG</a>
                <button className={dl} onClick={() => copy(c.url)}>{copied === c.url ? "Copied ✓" : "Copy link"}</button>
              </div>
              <p className="mt-2 text-xs text-zinc-500">SVG stays sharp at any size, best for printers and posters.</p>
            </div>
          </li>
        ))}
      </ul>

      <section className="mt-8">
        <h2 className="text-lg font-semibold">Add a location QR (optional)</h2>
        <p className="mb-2 text-sm text-zinc-600">Same menu, but orders will remember where they came from. For example &quot;Table 1&quot; or &quot;Outdoor&quot;.</p>
        <form onSubmit={add} className="flex gap-2">
          <input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={40} placeholder="e.g. Table 1" aria-label="Location name"
            className="min-w-0 flex-1 rounded-lg border border-zinc-300 px-3 py-3" />
          <button disabled={busy || !label.trim()} className="rounded-lg bg-orange-600 px-5 py-3 font-semibold text-white disabled:opacity-50">Add</button>
        </form>
        <p role="alert" aria-live="polite" className="mt-2 min-h-5 text-sm text-red-600">{error}</p>
      </section>
    </main>
  );
}
