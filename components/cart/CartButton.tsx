"use client";

import Link from "next/link";
import { useCart } from "./CartProvider";

export default function CartButton() {
  const { count, ready } = useCart();
  const n = ready ? count : 0;
  return (
    <Link href="/cart" aria-label={`Cart, ${n} item${n === 1 ? "" : "s"}`} className="relative flex h-11 w-11 items-center justify-center rounded-full bg-orange-50 text-orange-800">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <circle cx="9" cy="20" r="1.5" /><circle cx="18" cy="20" r="1.5" /><path d="M2 3h3l2.6 12.4a1 1 0 0 0 1 .8h8.8a1 1 0 0 0 1-.8L20 7H6" />
      </svg>
      {n > 0 && (
        <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-orange-600 px-1 text-xs font-bold text-white">{n}</span>
      )}
    </Link>
  );
}
