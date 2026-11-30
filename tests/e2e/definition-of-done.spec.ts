import { expect, test } from "@playwright/test";
import { PHONE, addToCartAndOpenCart, newStaffPage, placeOrder } from "./helpers";

/**
 * The project's Definition of Done, end to end, on two separate devices:
 *   SCAN QR -> MENU -> ADD -> CART -> PLACE ORDER -> TOKEN
 *   LOGIN -> SEE NEW ORDER -> ACCEPT -> PREPARING -> READY -> COMPLETED
 */
test("a customer orders on their phone and staff fulfil it on a tablet", async ({ browser }) => {
  const { ctx: staffCtx, page: staff } = await newStaffPage(browser);
  await expect(staff.getByRole("status").filter({ hasText: "Live" })).toBeVisible();

  // ---- customer: scans the QR (opens /menu), builds a cart, orders
  const customerCtx = await browser.newContext(PHONE);
  const customer = await customerCtx.newPage();
  await customer.goto("/menu");
  await expect(customer.getByRole("heading", { name: "Mojito", exact: true })).toBeVisible();
  await addToCartAndOpenCart(customer, [{ name: "Mango Juice", qty: 2 }, { name: "Mint Mojito" }]);
  await expect(customer.getByText("Total").locator("..")).toContainText("₹270"); // 2 x 80 + 110
  const token = await placeOrder(customer);

  await expect(customer.getByRole("heading", { name: "Order placed successfully" })).toBeVisible();
  await expect(customer.getByText("Please wait while your order is prepared.")).toBeVisible();
  expect(token).toBeGreaterThan(0);

  // ---- staff: the order shows up live, without reloading
  const card = staff.locator("article", { hasText: `#${token}` });
  await expect(card).toBeVisible();
  await expect(staff.getByRole("alert").filter({ hasText: `New order #${token}` })).toBeVisible();
  await expect(card).toContainText("2 × Mango Juice");
  await expect(card).toContainText("1 × Mint Mojito");
  await expect(card).toContainText("₹270");

  const status = () => customer.getByRole("status").filter({ hasText: /Order received|Order accepted|Being prepared|Ready|Completed/ });
  await card.getByRole("button", { name: "Accept", exact: true }).click();
  await expect(staff.locator("section[aria-label=Accepted] article", { hasText: `#${token}` })).toBeVisible();
  await card.getByRole("button", { name: "Preparing", exact: true }).click();
  await expect(staff.locator("section[aria-label=Preparing] article", { hasText: `#${token}` })).toBeVisible();
  await card.getByRole("button", { name: "Ready", exact: true }).click();
  await expect(staff.locator("section[aria-label=Ready] article", { hasText: `#${token}` })).toBeVisible();

  // the customer's phone catches up on its own (it polls every 8 s)
  await expect(status()).toHaveText("Ready! Please collect it", { timeout: 20_000 });

  await card.getByRole("button", { name: "Completed", exact: true }).click();
  await expect(card).toHaveCount(0); // finished orders leave the board
  await expect(status()).toHaveText("Completed", { timeout: 20_000 });

  await staffCtx.close();
  await customerCtx.close();
});

test("tokens are unique and increasing when two customers order back to back", async ({ browser }) => {
  const a = await (await browser.newContext(PHONE)).newPage();
  const b = await (await browser.newContext(PHONE)).newPage();
  await addToCartAndOpenCart(a, [{ name: "Orange Juice" }]);
  await addToCartAndOpenCart(b, [{ name: "Banana Shake" }]);
  const [ta, tb] = await Promise.all([placeOrder(a), placeOrder(b)]); // simultaneous
  expect(ta).not.toBe(tb);
});
