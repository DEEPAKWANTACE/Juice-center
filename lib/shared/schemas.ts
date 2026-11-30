import { z } from "zod";

export const loginSchema = z.strictObject({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(1).max(200),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const uuidSchema = z.uuid();

const categoryName = z.string().trim().min(1, "Name is required").max(40, "Max 40 characters");
const sortOrder = z.number().int().min(0).max(9999);

export const categoryCreateSchema = z.strictObject({
  name: categoryName,
  sortOrder: sortOrder.optional(),
  isActive: z.boolean().optional(),
});

export const categoryUpdateSchema = z
  .strictObject({
    name: categoryName.optional(),
    sortOrder: sortOrder.optional(),
    isActive: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, "Nothing to update");

export type CategoryCreate = z.infer<typeof categoryCreateSchema>;
export type CategoryUpdate = z.infer<typeof categoryUpdateSchema>;

const productName = z.string().trim().min(1, "Name is required").max(60, "Max 60 characters");
const optionalText = z
  .string()
  .trim()
  .max(200, "Max 200 characters")
  .transform((v) => (v === "" ? null : v))
  .nullable();
const imageName = z.string().regex(/^[0-9a-f-]{36}\.webp$/, "Invalid image");

export const productCreateSchema = z.strictObject({
  categoryId: z.uuid(),
  name: productName,
  description: optionalText.optional(),
  pricePaise: z.number().int("Price must be whole paise").min(0).max(1_000_000, "Max ₹10,000"),
  imageId: imageName.nullable().optional(),
  isAvailable: z.boolean().optional(),
  sortOrder: sortOrder.optional(),
});

export const productUpdateSchema = z
  .strictObject({
    categoryId: z.uuid().optional(),
    name: productName.optional(),
    description: optionalText.optional(),
    pricePaise: z.number().int().min(0).max(1_000_000, "Max ₹10,000").optional(),
    imageId: imageName.nullable().optional(),
    isAvailable: z.boolean().optional(),
    sortOrder: sortOrder.optional(),
  })
  .refine((v) => Object.keys(v).length > 0, "Nothing to update");

export const availabilitySchema = z.strictObject({ isAvailable: z.boolean() });

export type ProductCreate = z.infer<typeof productCreateSchema>;
export type ProductUpdate = z.infer<typeof productUpdateSchema>;

// Strip control characters (keeps normal text incl. emoji/Indic scripts) so notes are safe to print/log
const stripControl = (s: string) => s.replace(/[\u0000-\u001f\u007f]/g, " ");

export const orderCreateSchema = z.strictObject({
  idempotencyKey: z.uuid(),
  qr: z.string().regex(/^[a-z0-9-]{1,40}$/).optional(),
  note: z
    .string()
    .transform((v) => stripControl(v).trim())
    .pipe(z.string().max(140, "Max 140 characters"))
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional(),
  items: z
    .array(
      z.strictObject({
        productId: z.uuid(),
        quantity: z.number().int("Quantity must be a whole number").min(1).max(20, "Max 20 of one item"),
      }),
    )
    .min(1, "Your cart is empty")
    .max(30, "Too many items")
    .refine((items) => new Set(items.map((i) => i.productId)).size === items.length, "Duplicate items"),
});
export type OrderCreate = z.infer<typeof orderCreateSchema>;

export const publicIdSchema = z.string().regex(/^[A-Za-z0-9_-]{22}$/);

export const orderStatusUpdateSchema = z.strictObject({
  // PENDING is never a valid target: orders cannot go backwards
  status: z.enum(["ACCEPTED", "PREPARING", "READY", "COMPLETED", "CANCELLED"]),
});

export const qrCodeSlug = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Use lowercase letters, numbers and dashes").min(1).max(40);

export const qrCreateSchema = z.strictObject({
  label: z.string().trim().min(1, "Label is required").max(40, "Max 40 characters"),
  code: qrCodeSlug.optional(),
});

export const qrImageQuery = z.object({
  format: z.enum(["png", "svg"]).default("png"),
  size: z.coerce.number().int().min(128).max(2048).default(1024),
  download: z.enum(["1", "0"]).default("0"),
});

/** "Table 1 (Window)" -> "table-1-window" */
export function slugify(label: string): string {
  return label
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "") // drop accents (é -> e) instead of turning them into dashes
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
}

export const settingsUpdateSchema = z
  .strictObject({
    shopName: z.string().trim().min(1, "Shop name is required").max(40, "Max 40 characters").optional(),
    acceptingOrders: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, "Nothing to update");
