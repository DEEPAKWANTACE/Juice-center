import { AppError } from "./errors";
import { getEnv } from "./env";
import { globalSingleton } from "./singleton";

/** In-memory fixed-window limiter. Sufficient for a single-instance deployment (see docs). */
type Bucket = { count: number; resetAt: number };
const buckets = globalSingleton("rate-limit", () => new Map<string, Bucket>());

function bucket(key: string, windowMs: number, now: number): Bucket {
  let b = buckets.get(key);
  if (!b || b.resetAt <= now) {
    b = { count: 0, resetAt: now + windowMs };
    buckets.set(key, b);
    if (buckets.size > 10_000) for (const [k, v] of buckets) if (v.resetAt <= now) buckets.delete(k);
  }
  return b;
}

function tooMany(b: Bucket, now: number): never {
  const retry = Math.max(1, Math.ceil((b.resetAt - now) / 1000));
  throw new AppError("RATE_LIMITED", "Too many attempts. Please try again later.", {
    headers: { "Retry-After": String(retry) },
  });
}

/** Count one hit; throw RATE_LIMITED when over `max` within `windowMs`. */
export function hit(key: string, max: number, windowMs: number, now = Date.now()): void {
  const b = bucket(key, windowMs, now);
  b.count++;
  if (b.count > max) tooMany(b, now);
}

/** Throw if the key is already at/over `max` (does not count). */
export function assertUnder(key: string, max: number, windowMs: number, now = Date.now()): void {
  const b = bucket(key, windowMs, now);
  if (b.count >= max) tooMany(b, now);
}

export function recordFailure(key: string, windowMs: number, now = Date.now()): void {
  bucket(key, windowMs, now).count++;
}

export function clearKey(key: string): void {
  buckets.delete(key);
}

export function resetAllLimits(): void {
  buckets.clear();
}

const IP_SHAPE = /^[0-9a-fA-F:.]{3,45}$/;

/**
 * The client's IP as seen by OUR proxy. X-Forwarded-For is a list where every proxy appends the
 * address it received the request from, so only the entry added by our own proxy (counting from
 * the right) can be trusted; the left-most entries are whatever the client chose to send.
 */
export function clientIp(req: Request, hops = getEnv().TRUSTED_PROXY_HOPS): string {
  if (hops === 0) return "direct";
  const list = (req.headers.get("x-forwarded-for") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const ip = list.length >= hops ? list[list.length - hops] : list[0];
  return ip && IP_SHAPE.test(ip) ? ip : "unknown";
}
