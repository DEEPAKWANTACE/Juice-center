import Link from "next/link";

export const metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col items-center justify-center p-8 text-center">
      <p className="text-6xl font-extrabold text-orange-600">404</p>
      <h1 className="mt-3 text-xl font-semibold">We couldn&apos;t find that page</h1>
      <p className="mt-1 text-zinc-600">The link may be old or mistyped.</p>
      <Link href="/menu" className="mt-6 inline-flex min-h-11 items-center rounded-xl bg-orange-600 px-6 font-semibold text-white">
        Go to the menu
      </Link>
    </main>
  );
}
