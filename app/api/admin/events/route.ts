import { AppError, apiHandler } from "@/lib/server/errors";
import { requireAdminApi } from "@/lib/server/auth/guard";
import { LOOKBACK_MS, MAX_STREAMS, activeStreamCount, createOrderEventStream } from "@/lib/server/events";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function parseCursor(raw: string | null): Date | null {
  if (!raw) return null;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

export const GET = apiHandler(async (req) => {
  await requireAdminApi(req);
  if (activeStreamCount() >= MAX_STREAMS) throw new AppError("RATE_LIMITED", "Too many live connections. Close another dashboard tab.");

  // EventSource resends the last event id automatically when it reconnects
  const since =
    parseCursor(req.headers.get("last-event-id")) ??
    parseCursor(new URL(req.url).searchParams.get("since")) ??
    new Date(Date.now() - LOOKBACK_MS);

  const stream = createOrderEventStream({
    since,
    signal: req.signal,
    authCheck: () => requireAdminApi(req).then(() => true, () => false),
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no", // tell nginx-style proxies not to buffer
    },
  });
});
