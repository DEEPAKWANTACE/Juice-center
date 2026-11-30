import { randomUUID } from "node:crypto";
import { ZodError } from "zod";
import { readJsonBody } from "./body";
import { logError } from "./log";

export type ErrorCode =
  | "VALIDATION_ERROR" | "UNAUTHENTICATED" | "FORBIDDEN" | "BAD_ORIGIN" | "NOT_FOUND"
  | "CONFLICT" | "INVALID_TRANSITION" | "CATEGORY_NOT_EMPTY" | "ITEM_UNAVAILABLE"
  | "ORDERS_PAUSED" | "RATE_LIMITED" | "PAYLOAD_TOO_LARGE" | "UNSUPPORTED_MEDIA" | "INTERNAL";

const STATUS: Record<ErrorCode, number> = {
  VALIDATION_ERROR: 400, UNAUTHENTICATED: 401, FORBIDDEN: 403, BAD_ORIGIN: 403, NOT_FOUND: 404,
  CONFLICT: 409, INVALID_TRANSITION: 409, CATEGORY_NOT_EMPTY: 409, ITEM_UNAVAILABLE: 422,
  ORDERS_PAUSED: 422, RATE_LIMITED: 429, PAYLOAD_TOO_LARGE: 413, UNSUPPORTED_MEDIA: 415, INTERNAL: 500,
};

export class AppError extends Error {
  readonly status: number;
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly extra: { fields?: Record<string, string>; details?: unknown; headers?: Record<string, string> } = {},
  ) {
    super(message);
    this.status = STATUS[code];
  }
}

export function fieldErrors(err: ZodError): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of err.issues) fields[issue.path.join(".") || "_"] ??= issue.message;
  return fields;
}

/** Maps any thrown value to the uniform error JSON. Never leaks internals. */
export function errorResponse(err: unknown, requestId?: string): Response {
  const headers: Record<string, string> = requestId ? { "X-Request-Id": requestId } : {};
  if (err instanceof ZodError) {
    const first = err.issues[0];
    const where = first?.path.length ? `${first.path.join(".")}: ` : "";
    return Response.json(
      { error: { code: "VALIDATION_ERROR", message: first ? `${where}${first.message}` : "Invalid request", fields: fieldErrors(err) } },
      { status: 400, headers },
    );
  }
  if (err instanceof AppError) {
    const { fields, details, headers } = err.extra;
    return Response.json(
      { error: { code: err.code, message: err.message, ...(fields && { fields }), ...(details !== undefined && { details }) } },
      { status: err.status, headers: { ...headers, ...err.extra.headers } },
    );
  }
  // Unexpected: log the details server-side, return only a generic message and a reference id
  logError(err, { requestId });
  return Response.json(
    { error: { code: "INTERNAL", message: "Something went wrong. Please try again.", ...(requestId && { requestId }) } },
    { status: 500, headers },
  );
}

type Handler<C> = (req: Request, ctx: C) => Promise<Response> | Response;

/** Wrap a route handler so thrown errors become uniform JSON responses. */
export function apiHandler<C = unknown>(fn: Handler<C>): Handler<C> {
  return async (req, ctx) => {
    const requestId = randomUUID().slice(0, 8);
    try {
      return await fn(req, ctx);
    } catch (e) {
      return errorResponse(e, requestId);
    }
  };
}

/** Parse a JSON request body (size-capped) with a zod schema; strict objects reject unknown keys. */
export async function parseJson<T>(req: Request, schema: { parse(v: unknown): T }, maxBytes?: number): Promise<T> {
  return schema.parse(await readJsonBody(req, maxBytes));
}
