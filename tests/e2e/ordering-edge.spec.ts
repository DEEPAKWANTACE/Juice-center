import { expect, test } from "@playwright/test";
import { PHONE, addToCartAndOpenCart, api, newStaffPage, placeOrder } from "./helpers";

async function totalOrders(ctx: import("@playwright/test").BrowserContext) {
  const res = await ctx.request.get(api("/api/admin/orders?pageSize=1"));
  return (await res.json()).data.total as number;
}

test("double-tapping Place Order creates exactly one order", async ({ browser }) => {
  const { ctx: staffCtx } = await newStaffPage(browser);
  const before = await totalOrders(staffCtx);

  const customer = await (await browser.newContext(PHONE)).newPage();
  const posts: string[] = [];
  customer.on("request", (r) => { if (r.method() === "POST" && r.url().endsWith("/api/orders")) posts.push(r.url()); });
  await addToCartAndOpenCart(customer, [{ name: "French Fries" }]);
  await customer.getByRole("button", { name: /Place Order/ }).dblclick();
  await expect(customer).toHaveURL(/\/order\//);

  expect(posts).toHaveLength(1);
  expect(await totalOrders(staffCtx)).toBe(before + 1);

  // refreshing the confirmation page keeps the same token and does not create another order
  const token = await customer.getByTestId("token").innerText();
  await customer.reload();
  await expect(customer.getByTestId("token")).toHaveText(token);
  expect(await totalOrders(staffCtx)).toBe(before + 1);
  await staffCtx.close();
});

test("a retried request (same idempotency key) returns the same order", async ({ browser, request }) => {
  const menu = (await (await request.get(api("/api/menu"))).json()).data;
  const productId = menu.categories[0].products[0].id;
  const body = { idempotencyKey: crypto.randomUUID(), items: [{ productId, quantity: 1 }] };
  const first = await request.post(api("/api/orders"), { data: body });
  const second = await request.post(api("/api/orders"), { data: body });
  expect([first.status(), second.status()]).toEqual([201, 200]);
  expect((await second.json()).data.orderNumber).toBe((await first.json()).data.orderNumber);
  const changed = await request.post(api("/api/orders"), { data: { ...body, items: [{ productId, quantity: 5 }] } });
  expect(changed.status()).toBe(409);
  void browser;
});

test("pausing ordering stops orders everywhere, and resuming restores them", async ({ browser, request }) => {
  const { ctx: staffCtx, page: staff } = await newStaffPage(browser);
  const customer = await (await browser.newContext(PHONE)).newPage();
  await addToCartAndOpenCart(customer, [{ name: "Iced Tea" }]);
  await expect(customer.getByRole("button", { name: /Place Order/ })).toBeEnabled();

  await staff.goto("/admin");
  staff.once("dialog", (d) => d.accept());
  await staff.getByRole("switch", { name: "Orders: ON" }).click();
  await expect(staff.getByRole("switch", { name: "Orders: PAUSED" })).toBeVisible();
  try {
    await customer.reload();
    await expect(customer.getByText("Online ordering is paused")).toBeVisible();
    await expect(customer.getByRole("button", { name: /Place Order/ })).toBeDisabled();
    await expect(customer.locator("li").first()).toBeVisible(); // the cart is kept

    // and the server enforces it regardless of the UI
    const menu = (await (await request.get(api("/api/menu"))).json()).data;
    const res = await request.post(api("/api/orders"), { data: { idempotencyKey: crypto.randomUUID(), items: [{ productId: menu.categories[0].products[0].id, quantity: 1 }] } });
    expect(res.status()).toBe(422);
    expect((await res.json()).error.code).toBe("ORDERS_PAUSED");
  } finally {
    await staff.getByRole("switch", { name: "Orders: PAUSED" }).click();
    await expect(staff.getByRole("switch", { name: "Orders: ON" })).toBeVisible();
  }
  await customer.reload();
  await expect(customer.getByRole("button", { name: /Place Order/ })).toBeEnabled();
  expect(await placeOrder(customer)).toBeGreaterThan(0);
  await staffCtx.close();
});

test("an item that sells out while it is in someone's cart is handled gracefully", async ({ browser }) => {
  const { ctx: staffCtx, page: staff } = await newStaffPage(browser);
  const customer = await (await browser.newContext(PHONE)).newPage();
  await addToCartAndOpenCart(customer, [{ name: "Soft Drink (300ml)" }, { name: "Veg Sandwich" }]);
  await customer.getByRole("button", { name: /Place Order/ }).waitFor();
  await customer.waitForTimeout(800); // let the on-load menu check finish while it is still available

  await staff.goto("/admin/products");
  const sw = staff.getByRole("switch", { name: "Soft Drink (300ml) available" });
  await sw.uncheck();
  try {
    const before = await totalOrders(staffCtx);
    await customer.getByRole("button", { name: /Place Order/ }).click();
    await expect(customer.getByRole("alert").filter({ hasText: "ran out" })).toBeVisible();
    await expect(customer.getByRole("listitem").filter({ hasText: "Soft Drink (300ml)" })).toHaveCount(0); // removed from the cart
    await expect(customer.getByRole("status").filter({ hasText: "Soft Drink (300ml) is no longer available" })).toBeVisible(); // and explained
    await expect(customer.getByRole("listitem").filter({ hasText: "Veg Sandwich" })).toBeVisible(); // the rest stays
    expect(await totalOrders(staffCtx)).toBe(before); // nothing was created
    expect(await placeOrder(customer)).toBeGreaterThan(0); // and the customer can still order what's left
  } finally {
    await sw.check();
  }
  await staffCtx.close();
});
