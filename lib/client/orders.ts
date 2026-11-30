import { ApiError, apiFetch } from "./api";
import type { AdminOrderDTO } from "@/lib/server/services/admin-orders";
import type { OrderStatus } from "@/lib/shared/status";

export type MoveResult =
  | { ok: true; order: AdminOrderDTO }
  /** `conflict`: someone else already moved it, so the caller should reload. */
  | { ok: false; conflict: boolean; message: string };

export async function sendStatus(id: string, to: OrderStatus, orderNumber: number): Promise<MoveResult> {
  try {
    return { ok: true, order: await apiFetch<AdminOrderDTO>(`/api/admin/orders/${id}/status`, { method: "PATCH", body: { status: to } }) };
  } catch (e) {
    if (e instanceof ApiError && e.code === "INVALID_TRANSITION") {
      return { ok: false, conflict: true, message: `Order #${orderNumber} was already updated by someone else. The board has been refreshed.` };
    }
    return { ok: false, conflict: false, message: e instanceof ApiError ? e.message : "Could not update. Try again." };
  }
}
