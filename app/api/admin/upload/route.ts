import { AppError, apiHandler } from "@/lib/server/errors";
import { requireAdminApi } from "@/lib/server/auth/guard";
import { MAX_UPLOAD_BYTES, processAndStoreImage } from "@/lib/server/services/images";
import { imageUrl } from "@/lib/server/storage";

export const POST = apiHandler(async (req) => {
  await requireAdminApi(req);
  // Cheap early rejection before buffering the body (multipart overhead allowance: 64 KB)
  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > MAX_UPLOAD_BYTES + 64 * 1024) throw new AppError("PAYLOAD_TOO_LARGE", "Image must be 8 MB or smaller");

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    throw new AppError("VALIDATION_ERROR", "Expected a multipart form upload");
  }
  const file = form.get("file");
  if (!(file instanceof File)) throw new AppError("VALIDATION_ERROR", "Missing file", { fields: { file: "Required" } });
  const imageId = await processAndStoreImage(Buffer.from(await file.arrayBuffer()));
  return Response.json({ data: { imageId, url: imageUrl(imageId) } }, { status: 201 });
});
