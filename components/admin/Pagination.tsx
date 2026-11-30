import Link from "next/link";

export default function Pagination({ page, pageSize, total, hrefFor }: { page: number; pageSize: number; total: number; hrefFor: (page: number) => string }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  const btn = "inline-flex min-h-11 items-center rounded-lg border border-zinc-300 px-4 text-sm";
  return (
    <nav aria-label="Pagination" className="mt-4 flex items-center justify-between">
      {page > 1 ? <Link className={btn} href={hrefFor(page - 1)}>← Previous</Link> : <span />}
      <span className="text-sm text-zinc-600">Page {page} of {pages}</span>
      {page < pages ? <Link className={btn} href={hrefFor(page + 1)}>Next →</Link> : <span />}
    </nav>
  );
}
