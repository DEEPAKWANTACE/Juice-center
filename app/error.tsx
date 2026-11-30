"use client";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col items-center justify-center p-8 text-center">
      <h1 className="text-xl font-semibold">Something went wrong</h1>
      <p className="mt-1 text-zinc-600">Please try again. If it keeps happening, tell our staff.</p>
      {error.digest && <p className="mt-2 text-xs text-zinc-500">Reference: {error.digest}</p>}
      <button onClick={reset} className="mt-6 rounded-xl bg-orange-600 px-6 font-semibold text-white">Try again</button>
    </main>
  );
}
