"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import OrderActions from "@/components/admin/OrderActions";
import { sendStatus } from "@/lib/client/orders";
import type { AdminOrderDTO } from "@/lib/server/services/admin-orders";
import type { OrderStatus } from "@/lib/shared/status";

export default function OrderDetailActions({ order }: { order: Pick<AdminOrderDTO, "id" | "orderNumber" | "status"> }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function move(to: OrderStatus) {
    if (busy) return;
    setBusy(true);
    setError(null);
    const r = await sendStatus(order.id, to, order.orderNumber);
    if (!r.ok) setError(r.message);
    router.refresh(); // always show the truth, success or conflict
    setBusy(false);
  }

  return (
    <>
      <OrderActions order={order} busy={busy} onMove={move} />
      <p role="alert" aria-live="polite" className="min-h-5 text-center text-sm text-red-700">{error}</p>
    </>
  );
}
