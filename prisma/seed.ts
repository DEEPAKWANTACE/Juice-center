/* Demo seed. Idempotent: safe to re-run. Run with `npm run db:seed`. */
import { randomBytes } from "node:crypto";
import { PrismaClient, OrderStatus } from "@prisma/client";
import { hashPassword } from "../lib/server/auth/password";
import { businessDate } from "../lib/shared/business-date";

const db = new PrismaClient();

const MENU: Record<string, [name: string, rupees: number, description?: string][]> = {
  Mojito: [
    ["Virgin Mojito", 100, "Lime, mint and soda"],
    ["Mint Mojito", 110, "Extra fresh mint"],
    ["Blue Curacao Mojito", 120, "Sweet and citrusy"],
    ["Watermelon Mojito", 120, "Fresh watermelon and mint"],
  ],
  "Fresh Juice": [
    ["Mango Juice", 80, "Seasonal mango"],
    ["Orange Juice", 70, "Freshly squeezed"],
    ["Watermelon Juice", 70],
    ["Pineapple Juice", 80],
    ["Pomegranate Juice", 110],
    ["Mosambi Juice", 70],
  ],
  Shakes: [
    ["Chocolate Shake", 120, "Thick and creamy"],
    ["Mango Shake", 110],
    ["Banana Shake", 100],
    ["Strawberry Shake", 120],
    ["Oreo Shake", 130],
  ],
  "Cold Drinks": [
    ["Fresh Lime Soda", 50],
    ["Cold Coffee", 90],
    ["Iced Tea", 80],
    ["Soft Drink (300ml)", 40],
  ],
  Snacks: [
    ["French Fries", 90],
    ["Veg Sandwich", 80],
    ["Grilled Cheese Sandwich", 110],
    ["Samosa (2 pcs)", 40],
  ],
};

const publicId = () => randomBytes(16).toString("base64url");

async function seedMenu() {
  let order = 0;
  for (const [catName, products] of Object.entries(MENU)) {
    let cat = await db.category.findFirst({ where: { name: catName, deletedAt: null } });
    cat ??= await db.category.create({ data: { name: catName, sortOrder: order } });
    order++;
    let pOrder = 0;
    for (const [name, rupees, description] of products) {
      const exists = await db.product.findFirst({
        where: { categoryId: cat.id, name, deletedAt: null },
      });
      if (!exists) {
        await db.product.create({
          data: { categoryId: cat.id, name, description, pricePaise: rupees * 100, sortOrder: pOrder },
        });
      }
      pOrder++;
    }
  }
  // One sold-out item so the sold-out state is visible in demos
  await db.product.updateMany({ where: { name: "Pomegranate Juice" }, data: { isAvailable: false } });
}

async function seedSettings() {
  const defaults = {
    shop_name: "Juice Shop",
    accepting_orders: true,
    currency_symbol: "₹",
    timezone: "Asia/Kolkata",
    token_reset: "daily",
  };
  for (const [key, value] of Object.entries(defaults)) {
    await db.setting.upsert({ where: { key }, update: {}, create: { key, value } });
  }
  await db.qrCode.upsert({
    where: { code: "main" },
    update: {},
    create: { code: "main", label: "Main menu" },
  });
}

async function seedAdmin() {
  const email = process.env.ADMIN_EMAIL?.toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password) {
    console.warn("! ADMIN_EMAIL / ADMIN_PASSWORD not set, skipping admin user");
    return;
  }
  if (password.length < 10) throw new Error("ADMIN_PASSWORD must be at least 10 characters");
  const exists = await db.user.findUnique({ where: { email } });
  if (exists) return console.log(`= admin ${email} already exists (password unchanged)`);
  await db.user.create({
    data: { email, name: "Admin", passwordHash: await hashPassword(password) },
  });
  console.log(`+ admin ${email} created`);
}

async function seedDemoOrders() {
  if ((await db.order.count()) > 0) return console.log("= orders exist, skipping demo orders");
  const bd = businessDate();
  const qr = await db.qrCode.findUniqueOrThrow({ where: { code: "main" } });
  const byName = async (name: string) => db.product.findFirstOrThrow({ where: { name, deletedAt: null } });
  const [mango, mojito, shake, fries, orange] = await Promise.all([
    byName("Mango Juice"), byName("Mint Mojito"), byName("Chocolate Shake"),
    byName("French Fries"), byName("Orange Juice"),
  ]);
  const demos: { status: OrderStatus; note?: string; lines: [typeof mango, number][] }[] = [
    { status: "COMPLETED", lines: [[orange, 2], [fries, 1]] },
    { status: "READY", lines: [[shake, 1]] },
    { status: "PREPARING", lines: [[mango, 2], [mojito, 1]], note: "Less sugar" },
    { status: "ACCEPTED", lines: [[mojito, 2]] },
    { status: "PENDING", lines: [[mango, 2], [mojito, 1]] },
  ];
  let n = 0;
  for (const d of demos) {
    n++;
    const items = d.lines.map(([p, q]) => ({
      productId: p.id,
      productName: p.name,
      unitPricePaise: p.pricePaise,
      quantity: q,
      subtotalPaise: p.pricePaise * q,
    }));
    const now = new Date();
    await db.order.create({
      data: {
        publicId: publicId(),
        businessDate: bd,
        orderNumber: n,
        status: d.status,
        note: d.note,
        totalPaise: items.reduce((s, i) => s + i.subtotalPaise, 0),
        idempotencyKey: crypto.randomUUID(),
        qrCodeId: qr.id,
        acceptedAt: d.status !== "PENDING" ? now : null,
        readyAt: d.status === "READY" || d.status === "COMPLETED" ? now : null,
        completedAt: d.status === "COMPLETED" ? now : null,
        items: { create: items },
      },
    });
  }
  await db.orderCounter.upsert({
    where: { businessDate: bd },
    update: { lastNumber: n },
    create: { businessDate: bd, lastNumber: n },
  });
  console.log(`+ ${n} demo orders (one per status)`);
}

async function main() {
  await seedMenu();
  await seedSettings();
  await seedAdmin();
  await seedDemoOrders();
  console.log("Seed complete");
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => db.$disconnect());
