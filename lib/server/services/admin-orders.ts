import { Prisma } from "@prisma/client";
import { db } from "../db";
import { AppError } from "../errors";
import { businessDate, businessDateString, dateFromString } from "@/lib/shared/business-date";
import { getShopSettings } from "./settings";
import { ORDER_STATUSES, requiredFrom, type OrderStatus } from "@/lib/shared/status";

export const ACTIVE_STATUSES: OrderStatus[] = ["PENDING", "ACCEPTED", "PREPARING", "READY"];

export type AdminOrderDTO = {
  id: string;
  publicId: string;
  orderNumber: number;
  businessDate: string;
  status: OrderStatus;
  totalPaise: number;
  note: string | null;
  qrLabel: string | null;
  createdAt: string;
  updatedAt: string;
  acceptedAt: string | null;
  readyAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  items: { name: string; unitPricePaise: number; quantity: number; subtotalPaise: number }[];
};

export const adminOrderInclude = {
  items: { orderBy: [{ position: "asc" as const }, { productName: "asc" as const }] },
  qrCode: { select: { label: true } },
} satisfies Prisma.OrderInclude;
type Row = Prisma.OrderGetPayload<{ include: typeof adminOrderInclude }>;

const iso = (d: Date | null) => (d ? d.toISOString() : null);

export function toAdminOrderDTO(o: Row): AdminOrderDTO {
  return {
    id: o.id,
    publicId: o.publicId,
    orderNumber: o.orderNumber,
    businessDate: o.businessDate.toISOString().slice(0, 10),
    status: o.status,
    totalPaise: o.totalPaise,
    note: o.note,
    qrLabel: o.qrCode?.label ?? null,
    createdAt: o.createdAt.toISOString(),
    updatedAt: o.updatedAt.toISOString(),
    acceptedAt: iso(o.acceptedAt),
    readyAt: iso(o.readyAt),
    completedAt: iso(o.completedAt),
    cancelledAt: iso(o.cancelledAt),
    items: o.items.map((i) => ({ name: i.productName, unitPricePaise: i.unitPricePaise, quantity: i.quantity, subtotalPaise: i.subtotalPaise })),
  };
}

export type Dashboard = {
  date: string;
  /** Server clock at read time: the live feed's starting cursor (never trust the tablet's clock). */
  asOf: string;
  acceptingOrders: boolean;
  counts: Record<Lowercase<OrderStatus>, number> & { total: number };
  salesPaise: number;
};

/** Today's numbers (shop-local day). Sales = every order that wasn't cancelled. */
export async function getDashboard(now = new Date()): Promise<Dashboard> {
  const today = businessDate(now);
  const shop = await getShopSettings();
  const groups = await db.order.groupBy({
    by: ["status"],
    where: { businessDate: today },
    _count: { _all: true },
    _sum: { totalPaise: true },
  });
  const counts = Object.fromEntries(ORDER_STATUSES.map((s) => [s.toLowerCase(), 0])) as Dashboard["counts"];
  let total = 0;
  let sales = 0;
  for (const g of groups) {
    counts[g.status.toLowerCase() as Lowercase<OrderStatus>] = g._count._all;
    total += g._count._all;
    if (g.status !== "CANCELLED") sales += g._sum.totalPaise ?? 0;
  }
  counts.total = total;
  return { date: businessDateString(now), asOf: new Date().toISOString(), acceptingOrders: shop.acceptingOrders, counts, salesPaise: sales };
}

/** Orders still in progress, oldest first (FIFO), regardless of date so nothing is ever hidden. */
export async function listActiveOrders(): Promise<AdminOrderDTO[]> {
  const rows = await db.order.findMany({
    where: { status: { in: ACTIVE_STATUSES } },
    orderBy: { createdAt: "asc" },
    take: 200,
    include: adminOrderInclude,
  });
  return rows.map(toAdminOrderDTO);
}

export type ListFilter = {
  statuses?: OrderStatus[];
  date?: string;
  from?: string;
  to?: string;
  updatedSince?: Date;
  page: number;
  pageSize: number;
};
export type OrderPage = { orders: AdminOrderDTO[]; page: number; pageSize: number; total: number };

function whereFor(f: ListFilter): Prisma.OrderWhereInput {
  return {
    ...(f.statuses && { status: { in: f.statuses } }),
    ...(f.date && { businessDate: dateFromString(f.date) }),
    ...((f.from || f.to) && {
      businessDate: { ...(f.from && { gte: dateFromString(f.from) }), ...(f.to && { lte: dateFromString(f.to) }) },
    }),
    ...(f.updatedSince && { updatedAt: { gt: f.updatedSince } }),
  };
}

export async function listOrders(f: ListFilter): Promise<OrderPage> {
  const where = whereFor(f);
  const [total, rows] = await Promise.all([
    db.order.count({ where }),
    db.order.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (f.page - 1) * f.pageSize,
      take: f.pageSize,
      include: adminOrderInclude,
    }),
  ]);
  return { orders: rows.map(toAdminOrderDTO), page: f.page, pageSize: f.pageSize, total };
}

export async function getAdminOrder(id: string): Promise<AdminOrderDTO> {
  const o = await db.order.findUnique({ where: { id }, include: adminOrderInclude });
  if (!o) throw new AppError("NOT_FOUND", "Order not found");
  return toAdminOrderDTO(o);
}

export type HistoryPage = OrderPage & { summary: { count: number; salesPaise: number } };

export async function getHistory(f: ListFilter): Promise<HistoryPage> {
  const [page, agg] = await Promise.all([
    listOrders(f),
    db.order.aggregate({
      where: { ...whereFor(f), status: f.statuses ? { in: f.statuses.filter((s) => s !== "CANCELLED") } : { not: "CANCELLED" } },
      _count: { _all: true },
      _sum: { totalPaise: true },
    }),
  ]);
  return { ...page, summary: { count: agg._count._all, salesPaise: agg._sum.totalPaise ?? 0 } };
}

const STAMP: Partial<Record<OrderStatus, "acceptedAt" | "readyAt" | "completedAt" | "cancelledAt">> = {
  ACCEPTED: "acceptedAt",
  READY: "readyAt",
  COMPLETED: "completedAt",
  CANCELLED: "cancelledAt",
};

/**
 * Moves an order one step forward (or cancels it). The write is conditional on the
 * status we expect (`WHERE status = ...`), so two staff members tapping at once cannot
 * both succeed or overwrite each other: the loser gets 409 with the current status.
 */
export async function updateOrderStatus(id: string, to: OrderStatus): Promise<AdminOrderDTO> {
  const from = requiredFrom(to);
  const stamp = STAMP[to];
  const res = await db.order.updateMany({
    where: { id, status: from ? from : { in: ACTIVE_STATUSES } },
    data: { status: to, ...(stamp && { [stamp]: new Date() }) },
  });
  if (res.count === 0) {
    const current = await db.order.findUnique({ where: { id }, select: { status: true } });
    if (!current) throw new AppError("NOT_FOUND", "Order not found");
    throw new AppError("INVALID_TRANSITION", `This order is already ${current.status.toLowerCase()}`, {
      details: { currentStatus: current.status },
    });
  }
  return getAdminOrder(id);
}
