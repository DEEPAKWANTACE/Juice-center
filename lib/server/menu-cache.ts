/**
 * In-process cache for the public menu.
 *
 * Deliberately NOT Next's persistent data cache: that survives restarts and deploys, so after a
 * database restore (or a release that changes the menu's shape) customers could be served stale or
 * incompatible data. This cache lives only in memory, so every restart starts clean.
 *
 * Admin changes call revalidateMenu() and are visible immediately on this instance; any other
 * instance picks them up within TTL_MS (single instance is the supported deployment).
 */
export const MENU_TTL_MS = 30_000;

import { globalSingleton } from "./singleton";

type Entry<T> = { at: number; value: Promise<T> };
// Shared by the admin route handlers (which invalidate) and the public pages (which read).
// A plain module-level variable would be duplicated per bundle and invalidation would silently miss.
const state = globalSingleton("menu-cache", () => ({ entry: null as Entry<unknown> | null }));

export function getCachedMenu<T>(load: () => Promise<T>, now: () => number = Date.now): Promise<T> {
  const cur = state.entry;
  if (cur && now() - cur.at < MENU_TTL_MS) return cur.value as Promise<T>;
  const mine: Entry<T> = { at: now(), value: load() };
  state.entry = mine;
  // A failed load must never be cached, or one database blip would pin an error for the whole TTL
  mine.value.catch(() => { if (state.entry === mine) state.entry = null; });
  return mine.value;
}

/** Call after any change to categories, products or settings. */
export function revalidateMenu(): void {
  // Anything still loading was started before this change: it may be returned to callers already
  // waiting on it, but it is no longer stored, so the next request reads fresh data.
  state.entry = null;
}
