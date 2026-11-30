import { IMAGE_NAME_RE, readImage } from "@/lib/server/storage";

type Ctx = { params: Promise<{ name: string }> };

/** Public: product images. Names are unguessable, immutable uuids, so they can be cached forever. */
export async function GET(_req: Request, ctx: Ctx) {
  const { name } = await ctx.params;
  const data = IMAGE_NAME_RE.test(name) ? await readImage(name) : null;
  if (!data) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": "image/webp",
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'",
    },
  });
}
