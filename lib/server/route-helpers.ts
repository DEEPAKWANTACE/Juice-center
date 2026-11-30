import { AppError } from "./errors";
import { uuidSchema } from "@/lib/shared/schemas";

/** Route `[id]` params are untrusted. A malformed id is simply "not found". */
export function idParam(raw: string): string {
  const parsed = uuidSchema.safeParse(raw);
  if (!parsed.success) throw new AppError("NOT_FOUND", "Not found");
  return parsed.data;
}

export type IdCtx = { params: Promise<{ id: string }> };
