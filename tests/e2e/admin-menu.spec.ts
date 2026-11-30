import { expect, test } from "@playwright/test";
import sharp from "sharp";
import { rm } from "node:fs/promises";
import path from "node:path";
import { BASE_URL, E2E_ENV } from "../../playwright.config";
import { PHONE, newStaffPage } from "./helpers";

/** Removes anything this spec creates, so a failure can never leak state into other tests. */
async function cleanup(ctx: import("@playwright/test").BrowserContext) {
  const headers = { Origin: BASE_URL };
  const products = (await (await ctx.request.get(`${BASE_URL}/api/admin/products?q=E2E`)).json()).data ?? [];
  for (const p of products) await ctx.request.delete(`${BASE_URL}/api/admin/products/${p.id}`, { headers });
  const cats = (await (await ctx.request.get(`${BASE_URL}/api/admin/categories`)).json()).data ?? [];
  for (const c of cats.filter((c: { name: string }) => c.name.startsWith("E2E"))) await ctx.request.delete(`${BASE_URL}/api/admin/categories/${c.id}`, { headers });
}

test("staff manage the menu and customers see every change immediately", async ({ browser }) => {
  const { ctx: staffCtx, page: staff } = await newStaffPage(browser);
  const customerCtx = await browser.newContext(PHONE);
  const customer = await customerCtx.newPage();
  try {

  // ---- categories: add, and refuse to delete one that still has products
  await staff.goto("/admin/categories");
  await staff.getByLabel("New category name").fill("E2E Desserts");
  await staff.getByRole("button", { name: "Add", exact: true }).click();
  await expect(staff.getByText("E2E Desserts")).toBeVisible();

  staff.once("dialog", (d) => d.accept());
  await staff.getByRole("listitem").filter({ hasText: "Fresh Juice" }).getByRole("button", { name: "Delete" }).click();
  await expect(staff.getByRole("alert").filter({ hasText: "Remove or move" })).toBeVisible();
  await expect(staff.getByRole("listitem").filter({ hasText: "Fresh Juice" })).toBeVisible(); // still there

  // ---- product with a real photo upload (a phone-sized image, resized server-side)
  await staff.goto("/admin/products");
  await staff.getByRole("button", { name: "Add product" }).click();
  const dialog = staff.getByRole("dialog");
  await dialog.getByLabel("Name").fill("E2E Brownie");
  await dialog.getByLabel("Category").selectOption({ label: "E2E Desserts" });
  await dialog.getByLabel("Price (₹)").fill("150");
  await dialog.getByLabel("Description (optional)").fill("Warm and fudgy");
  const photo = await sharp({ create: { width: 2400, height: 1800, channels: 3, background: "#7a4a2a" } }).jpeg().toBuffer();
  await dialog.getByLabel("Upload photo").setInputFiles({ name: "brownie.jpg", mimeType: "image/jpeg", buffer: photo });
  await expect(dialog.getByAltText("Product preview")).toBeVisible();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(staff.getByRole("listitem").filter({ hasText: "E2E Brownie" })).toContainText("₹150");

  // ---- the customer sees it right away (cache invalidated), with the photo loaded
  await customer.goto("/menu");
  const row = customer.getByRole("listitem").filter({ hasText: "E2E Brownie" });
  await expect(row).toContainText("₹150");
  await expect(row).toContainText("Warm and fudgy");
  await row.scrollIntoViewIfNeeded(); // product photos are lazy-loaded: they only load near the viewport
  await expect.poll(() => row.locator("img").evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
  expect(await row.locator("img").evaluate((img: HTMLImageElement) => Math.max(img.naturalWidth, img.naturalHeight))).toBeLessThanOrEqual(800);

  // ---- availability switch: sold out instantly, Add button gone
  await Promise.all([
    staff.waitForResponse((r) => r.url().includes("/availability") && r.ok()), // the change has been saved...
    staff.getByRole("switch", { name: "E2E Brownie available" }).uncheck(),
  ]);
  await customer.reload(); // ...so this reload must show it
  await expect(customer.getByRole("listitem").filter({ hasText: "E2E Brownie" })).toContainText("Sold out");
  await expect(customer.getByRole("listitem").filter({ hasText: "E2E Brownie" }).getByRole("button")).toHaveCount(0);
  await staff.getByRole("switch", { name: "E2E Brownie available" }).check();

  // ---- edit the price
  await staff.getByRole("listitem").filter({ hasText: "E2E Brownie" }).getByRole("button", { name: "Edit" }).click();
  await staff.getByRole("dialog").getByLabel("Price (₹)").fill("175.50");
  await staff.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await expect(staff.getByRole("dialog")).toHaveCount(0); // closes only once the save succeeded
  await customer.reload();
  await expect(customer.getByRole("listitem").filter({ hasText: "E2E Brownie" })).toContainText("₹175.50");

  // ---- invalid input is explained, not swallowed
  await staff.getByRole("listitem").filter({ hasText: "E2E Brownie" }).getByRole("button", { name: "Edit" }).click();
  await staff.getByRole("dialog").getByLabel("Price (₹)").fill("abc");
  await staff.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await expect(staff.getByRole("dialog")).toContainText("Enter a price like 80 or 99.50");
  await staff.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();

  // ---- delete product, then its now-empty category
  staff.once("dialog", (d) => d.accept());
  await staff.getByRole("listitem").filter({ hasText: "E2E Brownie" }).getByRole("button", { name: "Delete" }).click();
  await expect(staff.getByRole("listitem").filter({ hasText: "E2E Brownie" })).toHaveCount(0);
  await customer.reload();
  await expect(customer.getByText("E2E Brownie")).toHaveCount(0);
  await expect(customer.getByRole("heading", { name: "E2E Desserts" })).toHaveCount(0); // empty categories are hidden

  await staff.goto("/admin/categories");
  staff.once("dialog", (d) => d.accept());
  await staff.getByRole("listitem").filter({ hasText: "E2E Desserts" }).getByRole("button", { name: "Delete" }).click();
  await expect(staff.getByRole("listitem").filter({ hasText: "E2E Desserts" })).toHaveCount(0);
  } finally {
    await cleanup(staffCtx);
    await staffCtx.close();
    await customerCtx.close();
  }
});

test("staff can upload only real images", async ({ browser }) => {
  const { ctx, page } = await newStaffPage(browser);
  await page.goto("/admin/products");
  await page.getByRole("button", { name: "Add product" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Upload photo").setInputFiles({ name: "evil.jpg", mimeType: "image/jpeg", buffer: Buffer.from("<?php system($_GET['c']); ?>") });
  await expect(dialog.getByRole("alert")).toContainText("Only JPEG, PNG or WebP");
  await ctx.close();
});

test("a product whose photo file has gone missing shows the placeholder, not a broken image", async ({ browser }) => {
  const { ctx: staffCtx } = await newStaffPage(browser);
  const customerCtx = await browser.newContext(PHONE);
  const customer = await customerCtx.newPage();
  const headers = { Origin: BASE_URL };
  try {
    const cat = (await (await staffCtx.request.post(`${BASE_URL}/api/admin/categories`, { data: { name: "E2E Photos" }, headers })).json()).data;
    const png = await sharp({ create: { width: 200, height: 200, channels: 3, background: "#123456" } }).png().toBuffer();
    const up = (await (await staffCtx.request.post(`${BASE_URL}/api/admin/upload`, { headers, multipart: { file: { name: "p.png", mimeType: "image/png", buffer: png } } })).json()).data;
    await staffCtx.request.post(`${BASE_URL}/api/admin/products`, { headers, data: { categoryId: cat.id, name: "E2E Photo Item", pricePaise: 5000, imageId: up.imageId } });

    // with the file present it is a real image
    await customer.goto("/menu");
    const row = customer.getByRole("listitem").filter({ hasText: "E2E Photo Item" });
    await row.scrollIntoViewIfNeeded();
    await expect(row.locator("img")).toHaveCount(1);
    await expect.poll(() => row.locator("img").evaluate((i: HTMLImageElement) => i.naturalWidth > 0)).toBe(true);

    // the file disappears (disk cleanup, bad restore...): customers must still get a tidy tile
    await rm(path.join(E2E_ENV.UPLOAD_DIR, "products", up.imageId), { force: true });
    // a first-time visitor (photos are cached as immutable, so a returning browser would still have it)
    const visitorCtx = await browser.newContext(PHONE);
    const visitor = await visitorCtx.newPage();
    await visitor.goto("/menu");
    const vrow = visitor.getByRole("listitem").filter({ hasText: "E2E Photo Item" });
    await vrow.scrollIntoViewIfNeeded();
    await expect(vrow.locator("img")).toHaveCount(0);
    await expect(vrow.locator("div[aria-hidden]").first()).toHaveText("E"); // lettered placeholder
    await expect(vrow).toContainText("₹50");
    await visitorCtx.close();
  } finally {
    await cleanup(staffCtx);
    await staffCtx.close();
    await customerCtx.close();
  }
});
