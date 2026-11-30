import type { AdminOrderDTO } from "@/lib/server/services/admin-orders";
import { isFinalStatus } from "@/lib/shared/status";

export type MergeResult = {
  orders: AdminOrderDTO[];
  /** PENDING orders never seen before in this session: these deserve an alert. */
  newOrders: AdminOrderDTO[];
  changed: boolean;
};

/**
 * Folds incoming order versions (from the live stream or polling) into the board's list.
 *  - stale / duplicate versions (updatedAt not newer than what we hold) are ignored
 *  - orders currently being updated by this user are left alone (their request is authoritative)
 *  - finished orders (completed/cancelled) leave the board
 *  - the list stays oldest-first (FIFO)
 */
export function mergeOrders(
  current: readonly AdminOrderDTO[],
  incoming: readonly AdminOrderDTO[],
  pending: ReadonlySet<string>,
  known: ReadonlySet<string>,
): MergeResult {
  const byId = new Map(current.map((o) => [o.id, o]));
  const newOrders: AdminOrderDTO[] = [];
  let changed = false;

  for (const o of [...incoming].sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))) {
    if (pending.has(o.id)) continue;
    const have = byId.get(o.id);
    if (have && have.updatedAt >= o.updatedAt) continue;
    if (isFinalStatus(o.status)) {
      if (byId.delete(o.id)) changed = true;
      continue;
    }
    if (!have && o.status === "PENDING" && !known.has(o.id)) newOrders.push(o);
    byId.set(o.id, o);
    changed = true;
  }

  const orders = [...byId.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.orderNumber - b.orderNumber);
  return { orders: changed ? orders : (current as AdminOrderDTO[]), newOrders, changed };
}

/** Pending orders to protect from a background refresh: keep our local copy for these ids. */
export function overlayPending(
  fresh: readonly AdminOrderDTO[],
  local: readonly AdminOrderDTO[],
  pending: ReadonlySet<string>,
): AdminOrderDTO[] {
  if (pending.size === 0) return [...fresh];
  const mine = new Map(local.map((o) => [o.id, o]));
  return fresh.map((o) => (pending.has(o.id) ? (mine.get(o.id) ?? o) : o));
}

export function summarizeItems(order: Pick<AdminOrderDTO, "items">): string {
  return order.items.map((i) => `${i.quantity} × ${i.name}`).join(", ");
}

export function describeNewOrders(numbers: number[]): string {
  if (numbers.length === 0) return "";
  if (numbers.length === 1) return `New order #${numbers[0]}`;
  return `${numbers.length} new orders: ${numbers.map((n) => `#${n}`).join(", ")}`;
}
