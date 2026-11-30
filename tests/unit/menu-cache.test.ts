import { beforeEach, describe, expect, it, vi } from "vitest";
import { MENU_TTL_MS, getCachedMenu, revalidateMenu } from "@/lib/server/menu-cache";

beforeEach(() => revalidateMenu());

const deferred = <T>() => {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
};

describe("getCachedMenu", () => {
  it("loads once and serves the cached value within the TTL", async () => {
    const load = vi.fn().mockResolvedValue("menu");
    expect(await getCachedMenu(load, () => 0)).toBe("menu");
    expect(await getCachedMenu(load, () => MENU_TTL_MS - 1)).toBe("menu");
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("reloads after the TTL", async () => {
    const load = vi.fn().mockResolvedValueOnce("old").mockResolvedValueOnce("new");
    expect(await getCachedMenu(load, () => 0)).toBe("old");
    expect(await getCachedMenu(load, () => MENU_TTL_MS)).toBe("new");
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("revalidateMenu() forces the next read to reload", async () => {
    const load = vi.fn().mockResolvedValueOnce("old").mockResolvedValueOnce("new");
    await getCachedMenu(load, () => 0);
    revalidateMenu();
    expect(await getCachedMenu(load, () => 1)).toBe("new");
  });

  it("concurrent readers share a single database load", async () => {
    const d = deferred<string>();
    const load = vi.fn().mockReturnValue(d.promise);
    const readers = Promise.all(Array.from({ length: 25 }, () => getCachedMenu(load, () => 0)));
    d.resolve("menu");
    expect(await readers).toEqual(Array(25).fill("menu"));
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("never caches a failure: the next read tries again", async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error("db blip")).mockResolvedValueOnce("menu");
    await expect(getCachedMenu(load, () => 0)).rejects.toThrow("db blip");
    expect(await getCachedMenu(load, () => 1)).toBe("menu");
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("a load that started BEFORE an invalidation is not stored as the fresh value", async () => {
    const slow = deferred<string>(); // read started before the admin's change
    const load = vi.fn().mockReturnValueOnce(slow.promise).mockResolvedValueOnce("after-change");

    const early = getCachedMenu(load, () => 0);
    revalidateMenu(); // admin changes something while that read is still running
    expect(await getCachedMenu(load, () => 1)).toBe("after-change"); // new reader gets fresh data, not the in-flight one

    slow.resolve("before-change"); // the old read finishes late...
    expect(await early).toBe("before-change"); // ...whoever was already waiting still gets it
    expect(await getCachedMenu(load, () => 2)).toBe("after-change"); // but it never overwrote the cache
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("a failure of an old load does not evict a newer cached value", async () => {
    const old = deferred<string>();
    const load = vi.fn().mockReturnValueOnce(old.promise).mockResolvedValueOnce("fresh");
    const first = getCachedMenu(load, () => 0).catch(() => "failed");
    revalidateMenu();
    await getCachedMenu(load, () => 1);
    old.reject(new Error("late failure"));
    expect(await first).toBe("failed");
    await getCachedMenu(load, () => 2);
    expect(load).toHaveBeenCalledTimes(2); // "fresh" is still cached
  });
});
