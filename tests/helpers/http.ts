export const ORIGIN = "http://localhost:3300";

export function jsonRequest(
  path: string,
  opts: { method?: string; body?: unknown; cookie?: string; origin?: string | null; ip?: string } = {},
): Request {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (opts.origin !== null) headers.origin = opts.origin ?? ORIGIN;
  if (opts.cookie) headers.cookie = opts.cookie;
  if (opts.ip) headers["x-forwarded-for"] = opts.ip;
  return new Request(`${ORIGIN}${path}`, {
    method: opts.method ?? "POST",
    headers,
    body: opts.body === undefined ? undefined : typeof opts.body === "string" ? opts.body : JSON.stringify(opts.body),
  });
}

/** Extracts `name=value` from a Set-Cookie header for reuse as a Cookie header. */
export function cookieFrom(res: Response): string {
  return (res.headers.get("set-cookie") ?? "").split(";")[0];
}
