"use client";

import { useState } from "react";
import { ApiError, apiFetch } from "@/lib/client/api";

/** Big, obvious open/closed switch for ordering. The menu itself always stays visible. */
export default function AcceptingToggle({ initial, onChange }: { initial: boolean; onChange?: (on: boolean) => void }) {
  const [on, setOn] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function flip() {
    if (busy) return;
    if (on && !confirm("Pause online ordering? Customers can still see the menu but won't be able to place orders.")) return;
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{ acceptingOrders: boolean }>("/api/admin/settings", { method: "PATCH", body: { acceptingOrders: !on } });
      setOn(res.acceptingOrders);
      onChange?.(res.acceptingOrders);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not change. Try again.");
    }
    setBusy(false);
  }

  return (
    <div className="inline-flex flex-col items-start">
      <button
        role="switch"
        aria-checked={on}
        onClick={flip}
        disabled={busy}
        className={`rounded-lg border px-3 py-2 text-sm font-semibold disabled:opacity-60 ${on ? "border-green-600 bg-green-50 text-green-800" : "border-red-600 bg-red-50 text-red-800"}`}
      >
        {on ? "Orders: ON" : "Orders: PAUSED"}
      </button>
      <span role="alert" className="text-xs text-red-700">{error}</span>
    </div>
  );
}
