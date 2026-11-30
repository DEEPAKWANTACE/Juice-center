/**
 * Next.js bundles pages and route handlers (and server layers) separately, so a plain module-level
 * variable is NOT shared between, say, an admin API route and the public menu page: each gets its
 * own copy. State that must be one-per-process (the database pool, the menu cache, rate-limit
 * counters) therefore lives on `globalThis`, keyed by a registered Symbol.
 * (In development it also survives hot reloads instead of leaking a new pool on every edit.)
 */
export function globalSingleton<T>(name: string, create: () => T): T {
  const store = globalThis as unknown as Record<symbol, unknown>;
  const key = Symbol.for(`qr-menu.${name}`);
  return (store[key] ??= create()) as T;
}
