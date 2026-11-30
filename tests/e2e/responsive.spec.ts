import { expect, test } from "@playwright/test";
import { api, layoutProblems, login } from "./helpers";

const VIEWPORTS = [
  { name: "small phone", width: 360, height: 740 },
  { name: "phone", width: 390, height: 844 },
  { name: "tablet portrait", width: 768, height: 1024 },
  { name: "tablet landscape", width: 1024, height: 768 },
  { name: "desktop", width: 1440, height: 900 },
];

for (const vp of VIEWPORTS) {
  test.describe(`${vp.name} ${vp.width}x${vp.height}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height }, hasTouch: vp.width < 1200 });

    test("customer pages: no horizontal scroll and every control is at least 44px", async ({ page, request }) => {
      const menu = (await (await request.get(api("/api/menu"))).json()).data;
      const product = menu.categories[0].products[0];
      const order = (await (await request.post(api("/api/orders"), { data: { idempotencyKey: crypto.randomUUID(), items: [{ productId: product.id, quantity: 1 }] } })).json()).data;

      await page.goto("/menu");
      await expect(page.getByRole("heading", { name: "Mojito", exact: true })).toBeVisible();
      expect(await layoutProblems(page), "/menu").toEqual({ hScroll: false, small: [] });

      await page.getByRole("button", { name: `Add ${product.name} to cart` }).click();
      expect(await layoutProblems(page), "/menu with cart bar").toEqual({ hScroll: false, small: [] });

      await page.getByRole("link", { name: /View cart/ }).click();
      await expect(page.getByRole("button", { name: /Place Order/ })).toBeVisible();
      expect(await layoutProblems(page), "/cart").toEqual({ hScroll: false, small: [] });

      await page.goto(`/order/${order.publicId}`);
      await expect(page.getByTestId("token")).toBeVisible();
      expect(await layoutProblems(page), "/order").toEqual({ hScroll: false, small: [] });
    });

    test("the cart's Place Order bar never hides the last line item", async ({ page }) => {
      await page.goto("/menu");
      for (const n of ["Mango Juice", "Orange Juice", "Banana Shake", "Iced Tea", "French Fries"]) {
        await page.getByRole("button", { name: `Add ${n} to cart` }).click();
      }
      await page.getByRole("link", { name: /View cart/ }).click();
      await expect(page.getByRole("button", { name: /Place Order/ })).toBeVisible(); // cart has rendered
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); // as far as the user can scroll
      const total = await page.getByText("Total").last().boundingBox();
      const bar = await page.getByRole("button", { name: /Place Order/ }).boundingBox();
      expect(total!.y + total!.height).toBeLessThanOrEqual(bar!.y + 1); // Total sits fully above the fixed bar
    });

    test("staff pages: no horizontal scroll and every control is at least 44px", async ({ page, request }) => {
      const menu = (await (await request.get(api("/api/menu"))).json()).data;
      const order = (await (await request.post(api("/api/orders"), { data: { idempotencyKey: crypto.randomUUID(), items: [{ productId: menu.categories[0].products[0].id, quantity: 1 }] } })).json()).data;
      await login(page);
      const orderId = (await (await page.request.get(api("/api/admin/orders?pageSize=50"))).json()).data.orders.find((o: { publicId: string }) => o.publicId === order.publicId).id;

      for (const path of ["/admin", "/admin/orders", `/admin/orders/${orderId}`, "/admin/history", "/admin/products", "/admin/categories", "/admin/qr", "/admin/settings"]) {
        await page.goto(path);
        await page.waitForLoadState("networkidle");
        expect(await layoutProblems(page), path).toEqual({ hScroll: false, small: [] });
      }
    });

    test("login page fits", async ({ page }) => {
      await page.goto("/admin/login");
      expect(await layoutProblems(page), "/admin/login").toEqual({ hScroll: false, small: [] });
    });
  });
}

test("the dashboard shows four columns on a landscape tablet and tabs on a phone", async ({ browser }) => {
  const tablet = await browser.newContext({ viewport: { width: 1024, height: 768 } });
  const t = await tablet.newPage();
  await login(t);
  await expect(t.getByRole("tablist")).toBeHidden();
  const cols = await t.locator("section[aria-label=Pending], section[aria-label=Accepted], section[aria-label=Preparing], section[aria-label=Ready]").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
  expect(new Set(cols).size).toBe(1); // all four sit side by side
  await tablet.close();

  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const p = await phone.newPage();
  await login(p);
  await expect(p.getByRole("tablist")).toBeVisible();
  await phone.close();
});

test("dark-mode phones still get a readable light design", async ({ browser }) => {
  const ctx = await browser.newContext({ colorScheme: "dark", viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await page.goto("/menu");
  const colors = await page.evaluate(() => ({
    title: getComputedStyle(document.querySelector("header h1")!).color,
    headerBg: getComputedStyle(document.querySelector("header")!).backgroundColor,
    body: getComputedStyle(document.body).backgroundColor,
  }));
  expect(colors.headerBg).toBe("rgb(255, 255, 255)");
  expect(colors.title).toBe("rgb(23, 23, 23)"); // dark text on the white header, not light-on-light
  expect(colors.body).toBe("rgb(255, 255, 255)");
  await ctx.close();
});
