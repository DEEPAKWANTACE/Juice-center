"use client";

export default function MenuError({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="mx-auto max-w-sm p-8 text-center">
      <p className="text-lg font-semibold">We couldn&apos;t load the menu.</p>
      <p className="mt-1 text-zinc-600">Please check your connection and try again.</p>
      <button onClick={reset} className="mt-4 rounded-lg bg-orange-600 px-5 py-3 font-semibold text-white">
        Try again
      </button>
    </main>
  );
}
