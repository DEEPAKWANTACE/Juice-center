import { Prisma } from "@prisma/client";
import { db } from "../db";
import { AppError } from "../errors";
import type { CategoryCreate, CategoryUpdate } from "@/lib/shared/schemas";

export type CategoryDTO = {
  id: string;
  name: string;
  sortOrder: number;
  isActive: boolean;
  productCount: number;
};

const select = {
  id: true, name: true, sortOrder: true, isActive: true,
  _count: { select: { products: { where: { deletedAt: null } } } },
} satisfies Prisma.CategorySelect;

type Row = Prisma.CategoryGetPayload<{ select: typeof select }>;
const toDTO = (r: Row): CategoryDTO => ({
  id: r.id, name: r.name, sortOrder: r.sortOrder, isActive: r.isActive, productCount: r._count.products,
});

function mapWriteError(e: unknown): never {
  if (e instanceof Prisma.PrismaClientKnownRequestError) {
    if (e.code === "P2002") throw new AppError("CONFLICT", "A category with this name already exists", { fields: { name: "Already exists" } });
    if (e.code === "P2025") throw new AppError("NOT_FOUND", "Category not found");
  }
  throw e;
}

export async function listCategories(): Promise<CategoryDTO[]> {
  const rows = await db.category.findMany({
    where: { deletedAt: null },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    select,
  });
  return rows.map(toDTO);
}

export async function createCategory(input: CategoryCreate): Promise<CategoryDTO> {
  try {
    let sortOrder = input.sortOrder;
    if (sortOrder === undefined) {
      const max = await db.category.aggregate({ where: { deletedAt: null }, _max: { sortOrder: true } });
      sortOrder = (max._max.sortOrder ?? -1) + 1;
    }
    return toDTO(await db.category.create({
      data: { name: input.name, sortOrder, isActive: input.isActive ?? true },
      select,
    }));
  } catch (e) {
    return mapWriteError(e);
  }
}

export async function updateCategory(id: string, input: CategoryUpdate): Promise<CategoryDTO> {
  try {
    // deletedAt filter inside the where makes a soft-deleted row behave as not found
    return toDTO(await db.category.update({ where: { id, deletedAt: null }, data: input, select }));
  } catch (e) {
    return mapWriteError(e);
  }
}

/** Soft delete. Blocked while the category still has (non-deleted) products. */
export async function deleteCategory(id: string): Promise<void> {
  await db.$transaction(async (tx) => {
    const cat = await tx.category.findFirst({ where: { id, deletedAt: null }, select: { id: true } });
    if (!cat) throw new AppError("NOT_FOUND", "Category not found");
    const count = await tx.product.count({ where: { categoryId: id, deletedAt: null } });
    if (count > 0) {
      throw new AppError("CATEGORY_NOT_EMPTY", `Remove or move its ${count} product${count === 1 ? "" : "s"} first`);
    }
    await tx.category.update({ where: { id }, data: { deletedAt: new Date() } });
  });
}
