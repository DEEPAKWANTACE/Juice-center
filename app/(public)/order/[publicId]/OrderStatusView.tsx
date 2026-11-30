"use client";

import { useEffect, useState } from "react";
import type { OrderDTO } from "@/lib/server/services/orders";
import { CUSTOMER_STATUS_LABEL, isFinalStatus } from "@/lib/shared/status";
import { formatPaise } from "@/lib/shared/money";

const POLL_MS = 8000;

export default function OrderStatusView({ initial }: { initial: OrderDTO }) {
  const [order, setOrder] = useState(initial);

  // Light polling so the customer sees "Ready" without refreshing; stops once final
  useEffect(() => {
    if (isFinalStatus(order.status)) return;
    const t = setInterval(async () => {
      try {
        const res = await fetch(`/api/orders/${order.publicId}`, { cache: "no-store" });
        if (res.ok) setOrder((await res.json()).data);
      } catch {
        /* keep showing the last known state */
      }
    }, POLL_MS);
    return () => clearInterval(t);
  }, [order.publicId, order.status]);

  const cancelled = order.status === "CANCELLED";
  return (
    <>
      <div aria-hidden className={`mx-auto flex h-16 w-16 items-center justify-center rounded-full text-3xl text-white ${cancelled ? "bg-red-500" : "bg-green-600"}`}>
        {cancelled ? "✕" : "✓"}
      </div>
      <h1 className="mt-4 text-2xl font-bold">{cancelled ? "Order cancelled" : "Order placed successfully"}</h1>

      <p className="mt-6 text-sm uppercase tracking-wide text-zinc-600">Your token</p>
      <p data-testid="token" className="text-7xl font-extrabold tracking-tight text-orange-600">#{order.orderNumber}</p>

      <p role="status" aria-live="polite" className="mt-4 inline-block rounded-full bg-white px-4 py-2 font-semibold shadow-sm">
        {CUSTOMER_STATUS_LABEL[order.status]}
      </p>
      {!isFinalStatus(order.status) && <p className="mt-3 text-zinc-600">Please wait while your order is prepared.</p>}

      <ul className="mt-8 divide-y divide-orange-100 rounded-2xl bg-white px-4 text-left shadow-sm">
        {order.items.map((i, idx) => (
          <li key={idx} className="flex justify-between gap-3 py-3">
            <span>{i.quantity} × {i.name}</span>
            <span className="font-medium">{formatPaise(i.subtotalPaise)}</span>
          </li>
        ))}
        <li className="flex justify-between py-3 text-lg font-bold">
          <span>Total</span>
          <span>{formatPaise(order.totalPaise)}</span>
        </li>
      </ul>
      {order.note && <p className="mt-3 text-sm text-zinc-600">Note: {order.note}</p>}
    </>
  );
}
