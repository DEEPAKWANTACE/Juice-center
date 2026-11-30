import { Prisma } from "@prisma/client";
import { db } from "../db";
import { AppError } from "../errors";
import { deleteImage, imageExists, imageUrl } from "../storage";
import type { ProductCreate, ProductUpdate } from "@/lib/shared/schemas";

export type ProductDTO = {
  id: string;
  categoryId: string;
  categoryName: string;
  name: string;
  description: string | null;
  pricePaise: number;
  imageId: string | null;
  imageUrl: string | null;
  isAvailable: boolean;
  sortOrder: number;
};

const select = {
  id: true, categoryId: true, name: true, description: true, pricePaise: true, imagePath: true,
  isAvailable: true, sortOrder: true, category: { select: { name: true } },
} satisfies Prisma.ProductSelect;

const toDTO = (r: Prisma.ProductGetPayload<{ select: typeof select }>): ProductDTO => ({
  id: r.id, categoryId: r.categoryId, categoryName: r.category.name, name: r.name,
  description: r.description, pricePaise: r.pricePaise, imageId: r.imagePath,
  imageUrl: imageUrl(r.imagePath), isAvailable: r.isAvailable, sortOrder: r.sortOrder,
});

function mapWriteError(e: unknown): never {
  if (e instanceof Prisma.PrismaClientKnownRequestError) {
    if (e.code === "P2002") throw new AppError("CONFLICT", "This category already has a product with that name", { fields: { name: "Already exists in this category" } });
    if (e.code === "P2025") throw new AppError("NOT_FOUND", "Product not found");
  }
  throw e;
}

async function assertCategory(categoryId: string) {
  const c = await db.category.findFirst({ where: { id: categoryId, deletedAt: null }, select: { id: true } });
  if (!c) throw new AppError("VALIDATION_ERROR", "Category not found", { fields: { categoryId: "Choose an existing category" } });
}
async function assertImage(imageId: string | null | undefined) {
  if (imageId && !(await imageExists(imageId))) {
    throw new AppError("VALIDATION_ERROR", "Image not found. Upload it again.", { fields: { imageId: "Upload it again" } });
  }
}

export async function listProducts(opts: { categoryId?: string; q?: string } = {}): Promise<ProductDTO[]> {
  const rows = await db.product.findMany({
    where: {
      deletedAt: null,
      category: { deletedAt: null },
      ...(opts.categoryId && { categoryId: opts.categoryId }),
      ...(opts.q && { name: { contains: opts.q, mode: "insensitive" } }),
    },
    orderBy: [{ category: { sortOrder: "asc" } }, { sortOrder: "asc" }, { createdAt: "asc" }],
    select,
  });
  return rows.map(toDTO);
}

export async function createProduct(input: ProductCreate): Promise<ProductDTO> {
  await assertCategory(input.categoryId);
  await assertImage(input.imageId);
  try {
    let sortOrder = input.sortOrder;
    if (sortOrder === undefined) {
      const max = await db.product.aggregate({ where: { categoryId: input.categoryId, deletedAt: null }, _max: { sortOrder: true } });
      sortOrder = (max._max.sortOrder ?? -1) + 1;
    }
    return toDTO(await db.product.create({
      data: {
        categoryId: input.categoryId, name: input.name, description: input.description ?? null,
        pricePaise: input.pricePaise, imagePath: input.imageId ?? null,
        isAvailable: input.isAvailable ?? true, sortOrder,
      },
      select,
    }));
  } catch (e) {
    return mapWriteError(e);
  }
}

export async function updateProduct(id: string, input: ProductUpdate): Promise<ProductDTO> {
  if (input.categoryId) await assertCategory(input.categoryId);
  await assertImage(input.imageId);
  const { imageId, ...rest } = input;
  try {
    const before = imageId !== undefined
      ? await db.product.findFirst({ where: { id, deletedAt: null }, select: { imagePath: true } })
      : null;
    const row = await db.product.update({
      where: { id, deletedAt: null },
      data: { ...rest, ...(imageId !== undefined && { imagePath: imageId }) },
      select,
    });
    // Old image is no longer referenced by this product; remove the file (best effort)
    if (before?.imagePath && before.imagePath !== imageId) await deleteImage(before.imagePath);
    return toDTO(row);
  } catch (e) {
    return mapWriteError(e);
  }
}

export async function setAvailability(id: string, isAvailable: boolean): Promise<ProductDTO> {
  return updateProduct(id, { isAvailable });
}

/** Soft delete: past orders keep their snapshot rows; the image file is kept for the record. */
export async function deleteProduct(id: string): Promise<void> {
  const res = await db.product.updateMany({ where: { id, deletedAt: null }, data: { deletedAt: new Date() } });
  if (res.count === 0) throw new AppError("NOT_FOUND", "Product not found");
}
