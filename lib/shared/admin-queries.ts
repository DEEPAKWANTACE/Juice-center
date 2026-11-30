import { z } from "zod";
import { ORDER_STATUSES } from "./status";
import { isValidDateString } from "./business-date";

const dateStr = z.string().refine(isValidDateString, "Use a real date as YYYY-MM-DD");

const statusList = z
  .string()
  .transform((v) => v.split(",").map((s) => s.trim().toUpperCase()).filter(Boolean))
  .pipe(z.array(z.enum(ORDER_STATUSES)).min(1).max(ORDER_STATUSES.length));

const page = z.coerce.number().int().min(1).max(10_000).default(1);
const pageSize = z.coerce.number().int().min(1).max(50).default(20);

export const orderListQuery = z.object({
  status: statusList.optional(),
  date: dateStr.optional(),
  /** ISO timestamp: only orders created/changed after it (polling catch-up) */
  since: z.iso.datetime({ offset: true }).optional(),
  page,
  pageSize,
});

export const historyQuery = z
  .object({ from: dateStr.optional(), to: dateStr.optional(), status: statusList.optional(), page, pageSize })
  .refine((q) => !q.from || !q.to || q.from <= q.to, { message: "'from' must not be after 'to'", path: ["from"] });

export type OrderListQuery = z.infer<typeof orderListQuery>;
export type HistoryQuery = z.infer<typeof historyQuery>;
