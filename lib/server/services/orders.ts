import { randomBytes } from "node:crypto";
import { Prisma } from "@prisma/client";
import { db } from "../db";
import { AppError } from "../errors";
import { businessDate } from "@/lib/shared/business-date";
import type { OrderStatus } from "@/lib/shared/status";
import type { OrderCreate } from "@/lib/shared/schemas";

export type OrderDTO = {
  publicId: string;
  orderNumber: number;
  status: OrderStatus;
  totalPaise: number;
  note: string | null;
  createdAt: string;
  items: { name: string; unitPricePaise: number; quantity: number; subtotalPaise: number }[];
};

const orderInclude = { items: { orderBy: [{ position: "asc" as const }, { productName: "asc" as const }] } } satisfies Prisma.OrderInclude;
type OrderRow = Prisma.OrderGetPayload<{ include: typeof orderInclude }>;

export function toOrderDTO(o: OrderRow): OrderDTO {
  return {
    publicId: o.publicId,
    orderNumber: o.orderNumber,
    status: o.status,
    totalPaise: o.totalPaise,
    note: o.note,
    createdAt: o.createdAt.toISOString(),
    items: o.items.map((i) => ({
      name: i.productName, unitPricePaise: i.unitPricePaise, quantity: i.quantity, subtotalPaise: i.subtotalPaise,
    })),
  };
}

const newPublicId = () => randomBytes(16).toString("base64url"); // 22 chars, 128 bits

/**
 * Atomically takes the next token for the day. Must run inside the order transaction:
 * the upsert row-locks the day's counter, serialising concurrent orders, and a rollback
 * releases the number again (so failed orders never leave gaps).
 */
export async function allocateOrderNumber(tx: Prisma.TransactionClient, date: Date): Promise<number> {
  const rows = await tx.$queryRaw<{ last_number: number }[]>`
    INSERT INTO order_counters (business_date, last_number)
    VALUES (${date}::date, 1)
    ON CONFLICT (business_date)
    DO UPDATE SET last_number = order_counters.last_number + 1
    RETURNING last_number`;
  return rows[0].last_number;
}

async function isAcceptingOrders(tx: Prisma.TransactionClient): Promise<boolean> {
  const s = await tx.setting.findUnique({ where: { key: "accepting_orders" } });
  return typeof s?.value === "boolean" ? s.value : true;
}

function sameOrder(existing: OrderRow, input: OrderCreate): boolean {
  const norm = (note: string | null | undefined) => note ?? null;
  if (norm(existing.note) !== norm(input.note)) return false;
  const want = new Map(input.items.map((i) => [i.productId, i.quantity]));
  if (existing.items.length !== want.size) return false;
  return existing.items.every((i) => i.productId && want.get(i.productId) === i.quantity);
}

async function replayOrConflict(key: string, input: OrderCreate): Promise<OrderDTO | null> {
  const existing = await db.order.findUnique({ where: { idempotencyKey: key }, include: orderInclude });
  if (!existing) return null;
  if (!sameOrder(existing, input)) {
    throw new AppError("CONFLICT", "This order was already submitted with different items. Please review your cart and try again.");
  }
  return toOrderDTO(existing);
}

export type CreateResult = { order: OrderDTO; replay: boolean };

export async function createOrder(input: OrderCreate): Promise<CreateResult> {
  // Fast path: a retry/double-click of an already-created order
  const replay = await replayOrConflict(input.idempotencyKey, input);
  if (replay) return { order: replay, replay: true };

  try {
    const order = await db.$transaction(async (tx) => {
      if (!(await isAcceptingOrders(tx))) {
        throw new AppError("ORDERS_PAUSED", "Online ordering is paused right now. Please tell our staff what you'd like.");
      }

      const ids = input.items.map((i) => i.productId);
      const products = await tx.product.findMany({
        where: { id: { in: ids }, deletedAt: null, category: { deletedAt: null, isActive: true } },
        select: { id: true, name: true, pricePaise: true, isAvailable: true },
      });
      const byId = new Map(products.map((p) => [p.id, p]));
      const problems = input.items
        .filter((i) => !byId.get(i.productId)?.isAvailable)
        .map((i) => ({
          productId: i.productId,
          name: byId.get(i.productId)?.name ?? null,
          reason: byId.has(i.productId) ? "sold_out" : "not_found",
        }));
      if (problems.length > 0) {
        throw new AppError("ITEM_UNAVAILABLE", "Some items are no longer available", { details: problems });
      }

      // Prices always come from the database, never from the client
      const lines = input.items.map((i, position) => {
        const p = byId.get(i.productId)!;
        return { position, productId: p.id, productName: p.name, unitPricePaise: p.pricePaise, quantity: i.quantity, subtotalPaise: p.pricePaise * i.quantity };
      });
      const total = lines.reduce((n, l) => n + l.subtotalPaise, 0);

      const qr = input.qr ? await tx.qrCode.findFirst({ where: { code: input.qr, isActive: true }, select: { id: true } }) : null;
      const orderNumber = await allocateOrderNumber(tx, businessDate());

      return tx.order.create({
        data: {
          publicId: newPublicId(),
          businessDate: businessDate(),
          orderNumber,
          totalPaise: total,
          note: input.note ?? null,
          idempotencyKey: input.idempotencyKey,
          qrCodeId: qr?.id ?? null,
          items: { create: lines },
        },
        include: orderInclude,
      });
    });
    return { order: toOrderDTO(order), replay: false };
  } catch (e) {
    // Two identical requests raced: the loser's transaction (and its counter bump) rolled back.
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      const won = await replayOrConflict(input.idempotencyKey, input);
      if (won) return { order: won, replay: true };
    }
    throw e;
  }
}

export async function getOrderByPublicId(publicId: string): Promise<OrderDTO | null> {
  const o = await db.order.findUnique({ where: { publicId }, include: orderInclude });
  return o ? toOrderDTO(o) : null;
}
