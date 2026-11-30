import sharp from "sharp";
import { AppError } from "../errors";
import { saveImage } from "../storage";

export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
const MAX_DIMENSION = 800;

function detect(b: Buffer): "jpeg" | "png" | "webp" | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (b.length >= 12 && b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP") return "webp";
  return null;
}

/**
 * Validates by magic bytes (never by filename/Content-Type), then decodes and re-encodes to a
 * bounded WebP. Re-encoding strips metadata/embedded payloads and shrinks phone photos.
 */
export async function processAndStoreImage(input: Buffer): Promise<string> {
  if (input.length === 0) throw new AppError("VALIDATION_ERROR", "The file is empty");
  if (input.length > MAX_UPLOAD_BYTES) throw new AppError("PAYLOAD_TOO_LARGE", "Image must be 8 MB or smaller");
  if (!detect(input)) throw new AppError("UNSUPPORTED_MEDIA", "Only JPEG, PNG or WebP images are allowed");
  try {
    const out = await sharp(input, { limitInputPixels: 50_000_000, failOn: "error" })
      .rotate()
      .resize({ width: MAX_DIMENSION, height: MAX_DIMENSION, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer();
    return await saveImage(out);
  } catch (e) {
    if (e instanceof AppError) throw e;
    throw new AppError("UNSUPPORTED_MEDIA", "That image could not be read. Try another file.");
  }
}
