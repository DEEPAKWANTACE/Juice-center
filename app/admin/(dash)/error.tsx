"use client";

export default function AdminError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="mx-auto max-w-md p-8 text-center">
      <h1 className="text-xl font-semibold">This page couldn&apos;t load</h1>
      <p className="mt-1 text-zinc-600">Check your connection and try again.</p>
      {error.digest && <p className="mt-2 text-xs text-zinc-500">Reference: {error.digest}</p>}
      <button onClick={reset} className="mt-5 rounded-xl bg-orange-600 px-6 font-semibold text-white">Try again</button>
    </main>
  );
}
