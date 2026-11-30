export default function AdminLoading() {
  return (
    <main className="p-4" aria-busy="true" aria-label="Loading">
      <div className="mb-4 h-8 w-40 animate-pulse rounded bg-zinc-200" />
      <div className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
        {Array.from({ length: 7 }, (_, i) => <div key={i} className="h-16 animate-pulse rounded-xl bg-zinc-100" />)}
      </div>
      <div className="grid gap-4 md:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => <div key={i} className="h-40 animate-pulse rounded-2xl bg-zinc-100" />)}
      </div>
    </main>
  );
}
