import { afterAll, describe, expect, it, vi } from "vitest";
import { globalSingleton } from "@/lib/server/singleton";

/**
 * Next.js gives pages and route handlers their OWN copy of every app module, so module-level
 * variables are not shared between them. These tests load each shared module twice (as two bundles
 * would) and check that state still really is shared. A plain module-level variable fails them.
 */
async function twoCopies<T>(path: string): Promise<[T, T]> {
  vi.resetModules();
  const a = (await import(/* @vite-ignore */ path)) as T;
  vi.resetModules();
  const b = (await import(/* @vite-ignore */ path)) as T;
  expect(a).not.toBe(b); // really two distinct module instances
  return [a, b];
}

describe("globalSingleton", () => {
  it("returns one instance per name and only creates it once", () => {
    const create = vi.fn(() => ({ n: 1 }));
    const a = globalSingleton("test-once", create);
    const b = globalSingleton("test-once", create);
    expect(a).toBe(b);
    expect(create).toHaveBeenCalledTimes(1);
    expect(globalSingleton("test-other", () => ({ n: 2 }))).not.toBe(a);
  });
});

describe("state shared across separately bundled copies of a module", () => {
  it("menu cache: an admin route's invalidation reaches the public page", async () => {
    type M = typeof import("@/lib/server/menu-cache");
    const [page, adminRoute] = await twoCopies<M>("@/lib/server/menu-cache");
    const load = vi.fn().mockResolvedValueOnce("old").mockResolvedValueOnce("new");
    expect(await page.getCachedMenu(load)).toBe("old");
    adminRoute.revalidateMenu(); // staff changed a price in the admin
    expect(await page.getCachedMenu(load)).toBe("new"); // customers see it immediately
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("database client: every copy gets the same connection pool", async () => {
    type D = typeof import("@/lib/server/db");
    const [a, b] = await twoCopies<D>("@/lib/server/db");
    expect(a.db).toBe(b.db);
  });

  it("rate limiter: counts are not reset by loading another copy", async () => {
    type R = typeof import("@/lib/server/rate-limit");
    const [a, b] = await twoCopies<R>("@/lib/server/rate-limit");
    a.resetAllLimits();
    a.hit("shared-key", 2, 60_000);
    a.hit("shared-key", 2, 60_000);
    expect(() => b.hit("shared-key", 2, 60_000)).toThrow(/Too many/);
    a.resetAllLimits();
  });

  it("live-stream counter: copies agree on how many streams are open", async () => {
    type E = typeof import("@/lib/server/events");
    const [a, b] = await twoCopies<E>("@/lib/server/events");
    const ac = new AbortController();
    const before = b.activeStreamCount();
    a.createOrderEventStream({ since: new Date(), signal: ac.signal, tickMs: 60_000 });
    expect(b.activeStreamCount()).toBe(before + 1);
    ac.abort();
    expect(b.activeStreamCount()).toBe(before);
  });
});

afterAll(() => vi.resetModules());
