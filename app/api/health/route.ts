import { db } from "@/lib/server/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await db.$queryRaw`SELECT 1`;
    return Response.json({ ok: true, db: true });
  } catch {
    // Never leak connection details
    return Response.json({ ok: false, db: false }, { status: 503 });
  }
}
