import Link from "next/link";

export default function OrderNotFound() {
  return (
    <main className="mx-auto max-w-sm p-8 pt-24 text-center">
      <h1 className="text-xl font-semibold">We couldn&apos;t find that order</h1>
      <p className="mt-1 text-zinc-600">The link may be mistyped. If you just ordered, please ask our staff for your token.</p>
      <Link href="/menu" className="mt-6 inline-flex min-h-11 items-center rounded-xl bg-orange-600 px-6 font-semibold text-white">Back to menu</Link>
    </main>
  );
}
