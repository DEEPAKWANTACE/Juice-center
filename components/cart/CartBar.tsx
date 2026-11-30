"use client";

import Link from "next/link";
import { useCart } from "./CartProvider";
import { formatPaise } from "@/lib/shared/money";

/** Floating "view cart" bar. Appears only once something is in the cart. */
export default function CartBar() {
  const { count, totalPaise, ready } = useCart();
  if (!ready || count === 0) return null;
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <Link href="/cart" className="mx-auto flex max-w-2xl items-center justify-between rounded-2xl bg-orange-600 px-5 py-4 font-semibold text-white shadow-lg">
        <span>View cart · {count} item{count === 1 ? "" : "s"}</span>
        <span>{formatPaise(totalPaise)}</span>
      </Link>
    </div>
  );
}
