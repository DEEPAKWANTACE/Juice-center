export const SHOP_TIMEZONE = "Asia/Kolkata";

/** Shop-local calendar date as YYYY-MM-DD (token counters reset on this). */
export function businessDateString(now: Date = new Date(), timeZone = SHOP_TIMEZONE): string {
  // en-CA formats as YYYY-MM-DD
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** Value to store in a Postgres DATE column via Prisma (UTC midnight of the local date). */
export function businessDate(now: Date = new Date(), timeZone = SHOP_TIMEZONE): Date {
  return new Date(`${businessDateString(now, timeZone)}T00:00:00.000Z`);
}

/** True only for real calendar dates in YYYY-MM-DD form (rejects 2026-02-31 etc.). */
export function isValidDateString(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00.000Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(s);
}

export const dateFromString = (s: string): Date => new Date(`${s}T00:00:00.000Z`);
