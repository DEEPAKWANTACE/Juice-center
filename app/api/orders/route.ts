import { apiHandler, parseJson } from "@/lib/server/errors";
import { clientIp, hit } from "@/lib/server/rate-limit";
import { createOrder } from "@/lib/server/services/orders";
import { orderCreateSchema } from "@/lib/shared/schemas";

const MAX_BODY_BYTES = 16 * 1024;
// Customers on the shop's own WiFi share one public IP, so this is deliberately generous:
// it stops scripted floods, not a busy lunch hour.
const ORDERS_PER_IP = 60;
const WINDOW_MS = 10 * 60 * 1000;

export const POST = apiHandler(async (req) => {
  hit(`order-ip:${clientIp(req)}`, ORDERS_PER_IP, WINDOW_MS);
  const input = await parseJson(req, orderCreateSchema, MAX_BODY_BYTES);
  const { order, replay } = await createOrder(input);
  return Response.json({ data: order }, { status: replay ? 200 : 201 });
});
