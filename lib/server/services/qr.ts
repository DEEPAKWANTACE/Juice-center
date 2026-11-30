import QRCode from "qrcode";
import { Prisma } from "@prisma/client";
import { db } from "../db";
import { getEnv } from "../env";
import { AppError } from "../errors";
import { qrCodeSlug, slugify } from "@/lib/shared/schemas";

export const MAIN_QR_CODE = "main";

export type QrDTO = { code: string; label: string; isActive: boolean; url: string };

/** The URL a QR points to. The main QR stays a clean `/menu`; location QRs add `?q=<code>`. */
export function qrTargetUrl(code: string): string {
  const base = getEnv().PUBLIC_BASE_URL.replace(/\/+$/, "");
  return code === MAIN_QR_CODE ? `${base}/menu` : `${base}/menu?q=${encodeURIComponent(code)}`;
}

// Pick fields explicitly: never spread a DB row into an API response
const toDTO = (r: { code: string; label: string; isActive: boolean }): QrDTO => ({
  code: r.code, label: r.label, isActive: r.isActive, url: qrTargetUrl(r.code),
});

/** Makes sure the default "main" QR exists (e.g. on a database that wasn't seeded). */
async function ensureMain() {
  await db.qrCode.upsert({ where: { code: MAIN_QR_CODE }, update: {}, create: { code: MAIN_QR_CODE, label: "Main menu" } });
}

export async function listQrCodes(): Promise<QrDTO[]> {
  await ensureMain();
  const rows = await db.qrCode.findMany({ orderBy: { createdAt: "asc" } });
  // "main" always first
  return rows.map(toDTO).sort((a, b) => Number(b.code === MAIN_QR_CODE) - Number(a.code === MAIN_QR_CODE));
}

export async function createQrCode(input: { label: string; code?: string }): Promise<QrDTO> {
  const code = input.code ?? slugify(input.label);
  if (!qrCodeSlug.safeParse(code).success) {
    throw new AppError("VALIDATION_ERROR", "Please use a label with letters or numbers", { fields: { label: "Use letters or numbers" } });
  }
  try {
    return toDTO(await db.qrCode.create({ data: { code, label: input.label } }));
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      throw new AppError("CONFLICT", "A QR code with that name already exists", { fields: { label: "Already exists" } });
    }
    throw e;
  }
}

export async function renderQr(code: string, format: "png" | "svg", size: number): Promise<{ body: Buffer | string; contentType: string; ext: string }> {
  if (code === MAIN_QR_CODE) await ensureMain();
  const row = await db.qrCode.findUnique({ where: { code } });
  if (!row) throw new AppError("NOT_FOUND", "QR code not found");
  const url = qrTargetUrl(row.code);
  // Level Q (25% recovery): printed codes get scuffed, wet and sun-faded
  const opts = { errorCorrectionLevel: "Q", margin: 4 } as const;
  if (format === "svg") {
    return { body: await QRCode.toString(url, { ...opts, type: "svg" }), contentType: "image/svg+xml; charset=utf-8", ext: "svg" };
  }
  return { body: await QRCode.toBuffer(url, { ...opts, type: "png", width: size }), contentType: "image/png", ext: "png" };
}
