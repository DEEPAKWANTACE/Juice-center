"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const ITEMS = [
  { href: "/admin", label: "Live orders", exact: true },
  { href: "/admin/orders", label: "All orders" },
  { href: "/admin/history", label: "History" },
  { href: "/admin/categories", label: "Categories" },
  { href: "/admin/products", label: "Products" },
  { href: "/admin/qr", label: "QR codes" },
  { href: "/admin/settings", label: "Settings" },
];

export default function AdminNav() {
  const path = usePathname();
  return (
    <nav aria-label="Admin" className="flex gap-1 overflow-x-auto border-b border-zinc-200 px-2">
      {ITEMS.map((i) => {
        const active = i.exact ? path === i.href : path.startsWith(i.href);
        return (
          <Link
            key={i.href}
            href={i.href}
            aria-current={active ? "page" : undefined}
            className={`whitespace-nowrap px-4 py-3 text-sm font-medium ${active ? "border-b-2 border-orange-600 text-orange-700" : "text-zinc-600"}`}
          >
            {i.label}
          </Link>
        );
      })}
    </nav>
  );
}
