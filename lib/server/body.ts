import { AppError } from "./errors";

export const DEFAULT_MAX_BODY = 64 * 1024;

/**
 * Reads a JSON body with a hard size cap. Unlike checking Content-Length, this also holds for
 * chunked uploads that never declare a length: reading stops (and the stream is cancelled) the
 * moment the cap is exceeded, so an anonymous client cannot make us buffer a huge body.
 */
export async function readJsonBody(req: Request, maxBytes = DEFAULT_MAX_BODY): Promise<unknown> {
  const declared = Number(req.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) throw new AppError("PAYLOAD_TOO_LARGE", "Request too large");
  if (!req.body) throw new AppError("VALIDATION_ERROR", "Body must be valid JSON");

  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw new AppError("PAYLOAD_TOO_LARGE", "Request too large");
    }
    chunks.push(value);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new AppError("VALIDATION_ERROR", "Body must be valid JSON");
  }
}
