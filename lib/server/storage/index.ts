import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { getEnv } from "../env";

/** Stored images are always server-generated `<uuid>.webp`; nothing user-supplied reaches the filesystem. */
export const IMAGE_NAME_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$/;

const dir = () => path.resolve(getEnv().UPLOAD_DIR, "products");
const file = (name: string) => {
  if (!IMAGE_NAME_RE.test(name)) throw new Error("Invalid image name");
  return path.join(dir(), name);
};

export const imageUrl = (name: string | null): string | null => (name ? `/api/images/${name}` : null);

export async function saveImage(data: Buffer): Promise<string> {
  const name = `${randomUUID()}.webp`;
  await mkdir(dir(), { recursive: true });
  await writeFile(file(name), data, { flag: "wx" });
  return name;
}

export async function imageExists(name: string): Promise<boolean> {
  if (!IMAGE_NAME_RE.test(name)) return false;
  return stat(file(name)).then((s) => s.isFile(), () => false);
}

export async function readImage(name: string): Promise<Buffer | null> {
  if (!IMAGE_NAME_RE.test(name)) return null;
  return readFile(file(name)).catch(() => null);
}

export async function deleteImage(name: string | null | undefined): Promise<void> {
  if (!name || !IMAGE_NAME_RE.test(name)) return;
  await rm(file(name), { force: true }).catch(() => undefined);
}
