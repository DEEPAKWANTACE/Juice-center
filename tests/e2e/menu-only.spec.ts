import { expect, test } from "@playwright/test";
import { PHONE } from "./helpers";

test("a customer can just read the menu: no account, no cart, nothing sent to the shop", async ({ browser }) => {
  const ctx = await browser.newContext(PHONE);
  const page = await ctx.newPage();
  const writes: string[] = [];
  page.on("request", (r) => { if (r.method() !== "GET") writes.push(`${r.method()} ${r.url()}`); });

  await page.goto("/menu");
  // categories, products, prices, availability
  for (const c of ["Mojito", "Fresh Juice", "Shakes", "Cold Drinks", "Snacks"]) {
    await expect(page.getByRole("heading", { name: c, exact: true })).toBeVisible();
  }
  const mango = page.getByRole("listitem").filter({ hasText: "Mango Juice" });
  await expect(mango).toContainText("₹80");
  await expect(page.getByRole("listitem").filter({ hasText: "Virgin Mojito" })).toContainText("₹100");
  await expect(page.getByRole("listitem").filter({ hasText: "Pomegranate Juice" })).toContainText("Sold out");
  await expect(page.getByRole("listitem").filter({ hasText: "Pomegranate Juice" }).getByRole("button")).toHaveCount(0);

  // jumping between categories works (sticky chips)
  await page.getByRole("link", { name: "Snacks" }).click();
  await expect(page.getByRole("heading", { name: "Snacks", exact: true })).toBeInViewport();

  // no login wall, no cart bar until something is added, and nothing was written anywhere
  await expect(page.getByText("View cart")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /sign in|log in|register/i })).toHaveCount(0);
  expect(writes).toEqual([]);
  expect(await page.evaluate(() => localStorage.getItem("cart:v1")).then((v) => (v ? JSON.parse(v).state.items.length : 0))).toBe(0);
  await ctx.close();
});

test("empty cart shows a helpful state and the cart survives a reload", async ({ browser }) => {
  const page = await (await browser.newContext(PHONE)).newPage();
  await page.goto("/cart");
  await expect(page.getByText("Your cart is empty")).toBeVisible();
  await expect(page.getByRole("button", { name: /Place Order/ })).toHaveCount(0);

  await page.goto("/menu");
  await page.getByRole("button", { name: "Add Cold Coffee to cart" }).click();
  await page.getByRole("button", { name: "Add one more Cold Coffee" }).click();
  await page.reload();
  await expect(page.getByRole("link", { name: /View cart · 2 items/ })).toBeVisible();

  // quantity controls and removal (with undo)
  await page.getByRole("link", { name: /View cart/ }).click();
  await page.getByRole("button", { name: "Remove one Cold Coffee" }).click();
  await expect(page.getByText("₹90").first()).toBeVisible();
  await page.getByRole("button", { name: "Remove Cold Coffee" }).click();
  await expect(page.getByText("Your cart is empty")).toBeVisible();
  // removing the LAST item must still offer Undo (it used to disappear with the cart)
  await expect(page.getByText("Removed Cold Coffee")).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByText("Cold Coffee").first()).toBeVisible();
  await expect(page.getByRole("button", { name: /Place Order/ })).toBeVisible();
});
