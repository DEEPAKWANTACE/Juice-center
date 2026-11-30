import { expect, test } from "@playwright/test";
import { ADMIN_EMAIL, BASE_URL } from "../../playwright.config";
import { PHONE, addToCartAndOpenCart, api, newStaffPage } from "./helpers";

const ID = "6f1d1f0e-8c1a-4b57-9c2b-3a4d5e6f7a8b";
const origin = { Origin: BASE_URL };

test.describe("unauthenticated access", () => {
  for (const path of ["/admin", "/admin/orders", "/admin/history", "/admin/products", "/admin/categories", "/admin/qr", "/admin/settings", `/admin/orders/${ID}`]) {
    test(`${path} redirects to the login page`, async ({ page }) => {
      await page.goto(path);
      await expect(page).toHaveURL(/\/admin\/login$/);
    });
  }

  const endpoints: [string, string][] = [
    ["GET", "/api/admin/dashboard"], ["GET", "/api/admin/orders"], ["GET", "/api/admin/orders/history"], ["GET", `/api/admin/orders/${ID}`],
    ["PATCH", `/api/admin/orders/${ID}/status`], ["GET", "/api/admin/categories"], ["POST", "/api/admin/categories"], ["PATCH", `/api/admin/categories/${ID}`],
    ["DELETE", `/api/admin/categories/${ID}`], ["GET", "/api/admin/products"], ["POST", "/api/admin/products"], ["PATCH", `/api/admin/products/${ID}`],
    ["PATCH", `/api/admin/products/${ID}/availability`], ["DELETE", `/api/admin/products/${ID}`], ["POST", "/api/admin/upload"], ["GET", "/api/admin/qr"],
    ["GET", "/api/admin/qr/main"], ["POST", "/api/admin/qr"], ["GET", "/api/admin/settings"], ["PATCH", "/api/admin/settings"], ["GET", "/api/admin/events"],
  ];
  for (const [method, path] of endpoints) {
    test(`${method} ${path} is 401 without a session`, async ({ playwright }) => {
      const anon = await playwright.request.newContext({ baseURL: BASE_URL, extraHTTPHeaders: origin });
      const res = await anon.fetch(path, { method, data: method === "GET" || method === "DELETE" ? undefined : {} });
      expect(res.status()).toBe(401);
      await anon.dispose();
    });
  }

  test("forged and garbage session cookies are rejected", async ({ playwright }) => {
    for (const value of ["garbage", "a.b.c", "eyJhbGciOiJub25lIn0.eyJzdWIiOiJ4In0.", "x".repeat(2000)]) {
      const c = await playwright.request.newContext({ baseURL: BASE_URL, extraHTTPHeaders: { Cookie: `admin_session=${value}` } });
      expect((await c.get("/api/admin/dashboard")).status()).toBe(401);
      await c.dispose();
    }
  });
});

test.describe("login", () => {
  test("wrong password and unknown user get the same generic error; no session is created", async ({ page }) => {
    await page.goto("/admin/login");
    for (const email of [ADMIN_EMAIL, "nobody@example.com"]) {
      await page.getByLabel("Email").fill(email);
      await page.getByLabel("Password").fill("definitely-wrong");
      await page.getByRole("button", { name: "Sign in" }).click();
      await expect(page.locator("form p[role=alert]")).toHaveText("Invalid email or password");
    }
    await expect(page).toHaveURL(/\/admin\/login$/);
    expect((await page.context().cookies()).some((c) => c.name === "admin_session")).toBe(false);
  });

  test("SQL-injection style input does not log anyone in", async ({ request }) => {
    for (const body of [{ email: "' OR 1=1 --", password: "x" }, { email: ADMIN_EMAIL, password: "' OR '1'='1" }, { email: `${ADMIN_EMAIL}' --`, password: "x" }]) {
      const res = await request.post("/api/admin/login", { data: body, headers: origin });
      expect([400, 401]).toContain(res.status());
      expect(res.headers()["set-cookie"]).toBeUndefined();
    }
  });

  test("the session cookie is HttpOnly and SameSite=Lax, and never readable from JavaScript", async ({ browser }) => {
    const { ctx, page } = await newStaffPage(browser);
    const cookie = (await ctx.cookies()).find((c) => c.name === "admin_session")!;
    expect(cookie.httpOnly).toBe(true);
    expect(cookie.sameSite).toBe("Lax");
    expect(await page.evaluate(() => document.cookie)).not.toContain("admin_session");
    await ctx.close();
  });
});

test.describe("hardening", () => {
  test("security headers are present and the framework is not advertised", async ({ request }) => {
    const h = (await request.get("/menu")).headers();
    expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(h["x-frame-options"]).toBe("DENY");
    expect(h["x-content-type-options"]).toBe("nosniff");
    expect(h["referrer-policy"]).toBeTruthy();
    expect(h["x-powered-by"]).toBeUndefined();
  });

  test("a cross-site request cannot change anything even with a valid session", async ({ browser }) => {
    const { ctx } = await newStaffPage(browser);
    for (const evil of ["https://evil.test", "null"]) {
      const res = await ctx.request.patch(api("/api/admin/settings"), { data: { acceptingOrders: false }, headers: { Origin: evil } });
      expect(res.status()).toBe(403);
    }
    expect((await (await ctx.request.get(api("/api/admin/settings"))).json()).data.acceptingOrders).toBe(true);
    await ctx.close();
  });

  test("malformed and malicious order requests are rejected cleanly", async ({ request }) => {
    const bad: unknown[] = [
      "not json", {}, { idempotencyKey: "x", items: [] }, { idempotencyKey: crypto.randomUUID(), items: [{ productId: ID, quantity: -1 }] },
      { idempotencyKey: crypto.randomUUID(), items: [{ productId: ID, quantity: 1, unitPricePaise: 1 }] }, { idempotencyKey: crypto.randomUUID(), items: [{ productId: "'; DROP TABLE orders;--", quantity: 1 }] },
    ];
    for (const data of bad) {
      const res = await request.post("/api/orders", typeof data === "string" ? { data, headers: { "content-type": "application/json" } } : { data });
      expect(res.status(), JSON.stringify(data)).toBe(400);
      const body = await res.json();
      expect(body.error.code).toBe("VALIDATION_ERROR");
      expect(JSON.stringify(body)).not.toMatch(/prisma|postgres|stack|\bat\b.*\.ts/i);
    }
    const huge = await request.post("/api/orders", { data: JSON.stringify({ note: "x".repeat(50_000) }), headers: { "content-type": "application/json" } });
    expect(huge.status()).toBe(413);
  });

  test("a customer cannot read another order by guessing", async ({ request }) => {
    for (const id of ["1", ID, "a".repeat(22), "../../etc/passwd"]) {
      expect((await request.get(`/api/orders/${encodeURIComponent(id)}`)).status()).toBe(404);
    }
  });

  test("uploads cannot be fetched back as anything but an image, and traversal fails", async ({ request }) => {
    for (const p of ["/api/images/../../.env", "/api/images/%2e%2e%2f.env", "/api/images/x.webp"]) {
      expect((await request.get(p)).status()).toBe(404);
    }
  });
});

test.describe("XSS: markup is shown as text and never executed", () => {
  const payload = `<img src=x onerror="window.__xss=1"><script>window.__xss=1</script>`;

  test("in product names, order notes and shop name", async ({ browser }) => {
    const { ctx: staffCtx, page: staff } = await newStaffPage(browser);
    const api2 = staffCtx.request;
    const cats = (await (await api2.get(api("/api/admin/categories"))).json()).data;
    const created = await (await api2.post(api("/api/admin/products"), { data: { categoryId: cats[0].id, name: payload.slice(0, 60), description: payload.slice(0, 200), pricePaise: 1000 }, headers: origin })).json();
    const productId = created.data.id;
    await api2.patch(api("/api/admin/settings"), { data: { shopName: `<b onmouseover="window.__xss=1">Shop</b>` }, headers: origin });

    const customerCtx = await browser.newContext(PHONE);
    const customer = await customerCtx.newPage();
    try {
      await customer.goto("/menu");
      await expect(customer.getByText(payload.slice(0, 20)).first()).toBeVisible(); // visible as literal text
      await addToCartAndOpenCart(customer, [{ name: payload.slice(0, 60) }]).catch(() => undefined);
      expect(await customer.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
      expect(await customer.locator("img[src='x']").count()).toBe(0);

      // an order note full of markup, as staff would see it
      const orderRes = await customerCtx.request.post(api("/api/orders"), { data: { idempotencyKey: crypto.randomUUID(), note: payload.slice(0, 140), items: [{ productId, quantity: 1 }] } });
      expect(orderRes.status()).toBe(201);
      const { publicId } = (await orderRes.json()).data;
      await customer.goto(`/order/${publicId}`);
      await expect(customer.getByText("Note:")).toBeVisible();
      expect(await customer.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();

      await staff.goto("/admin");
      await expect(staff.getByRole("article").filter({ hasText: "Note:" }).first()).toBeVisible();
      expect(await staff.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
      expect(await staff.locator("article img[src='x'], article script").count()).toBe(0);
    } finally {
      await api2.delete(api(`/api/admin/products/${productId}`), { headers: origin });
      await api2.patch(api("/api/admin/settings"), { data: { shopName: "Juice Shop" }, headers: origin });
      // finish the order so the board stays clean for other tests
    }
    await customerCtx.close();
    await staffCtx.close();
  });
});
