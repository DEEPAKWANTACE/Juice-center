export const ORDER_STATUSES = ["PENDING", "ACCEPTED", "PREPARING", "READY", "COMPLETED", "CANCELLED"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

/** Wording shown to customers on the confirmation page. */
export const CUSTOMER_STATUS_LABEL: Record<OrderStatus, string> = {
  PENDING: "Order received",
  ACCEPTED: "Order accepted",
  PREPARING: "Being prepared",
  READY: "Ready! Please collect it",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled. Please speak to our staff",
};

export const isFinalStatus = (s: OrderStatus) => s === "COMPLETED" || s === "CANCELLED";

// ---- Staff workflow: strictly forward, one step at a time; cancel from any active state ----

const NEXT: Partial<Record<OrderStatus, OrderStatus>> = {
  PENDING: "ACCEPTED",
  ACCEPTED: "PREPARING",
  PREPARING: "READY",
  READY: "COMPLETED",
};

export const nextStatus = (s: OrderStatus): OrderStatus | null => NEXT[s] ?? null;
export const isActiveStatus = (s: OrderStatus) => !isFinalStatus(s);

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  if (to === "CANCELLED") return isActiveStatus(from);
  return NEXT[from] === to;
}

/** The status an order must currently be in for `to` to be a valid move (null = any active status). */
export function requiredFrom(to: OrderStatus): OrderStatus | null {
  const entry = (Object.entries(NEXT) as [OrderStatus, OrderStatus][]).find(([, n]) => n === to);
  return entry ? entry[0] : null;
}

/** Big-button wording for staff: the action that moves an order INTO this status. */
export const ACTION_LABEL: Partial<Record<OrderStatus, string>> = {
  ACCEPTED: "Accept",
  PREPARING: "Preparing",
  READY: "Ready",
  COMPLETED: "Completed",
};
