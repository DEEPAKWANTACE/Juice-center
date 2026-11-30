"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function LoginForm() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const form = new FormData(e.currentTarget);
    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: form.get("email"), password: form.get("password") }),
      });
      if (res.ok) {
        router.replace("/admin");
        router.refresh();
        return;
      }
      const body = await res.json().catch(() => null);
      setError(
        res.status === 429
          ? "Too many attempts. Please wait a few minutes and try again."
          : (body?.error?.message ?? "Could not sign in. Please try again."),
      );
    } catch {
      setError("Network problem. Check your connection and try again.");
    }
    setBusy(false);
  }

  const input = "mt-1 w-full rounded-lg border border-zinc-300 px-3 py-3 text-base outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-200";
  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <label className="block text-sm font-medium">
        Email
        <input name="email" type="email" autoComplete="username" required className={input} />
      </label>
      <label className="block text-sm font-medium">
        Password
        <div className="relative">
          <input name="password" type={show ? "text" : "password"} autoComplete="current-password" required className={input} />
          <button type="button" onClick={() => setShow((s) => !s)} className="absolute right-2 top-1/2 -translate-y-1/2 px-2 py-1 text-sm text-zinc-600">
            {show ? "Hide" : "Show"}
          </button>
        </div>
      </label>
      <p role="alert" aria-live="polite" className="min-h-5 text-sm text-red-600">{error}</p>
      <button disabled={busy} className="w-full rounded-lg bg-orange-600 py-3 text-base font-semibold text-white disabled:opacity-60">
        {busy ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
