import { expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { ADMIN_EMAIL, ADMIN_PASSWORD, BASE_URL } from "../../playwright.config";

export const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } as const;
export const TABLET = { viewport: { width: 1024, height: 768 }, hasTouch: true } as const;

export async function newStaffPage(browser: Browser, opts: Parameters<Browser["newContext"]>[0] = TABLET): Promise<{ ctx: BrowserContext; page: Page }> {
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  await login(page);
  return { ctx, page };
}

export async function login(page: Page) {
  await page.goto("/admin/login");
  await page.getByLabel("Email").fill(ADMIN_EMAIL);
  await page.getByLabel("Password", { exact: false }).fill(ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

/** Adds products by exact name from the menu page and returns to the cart page. */
export async function addToCartAndOpenCart(page: Page, items: { name: string; qty?: number }[]) {
  await page.goto("/menu");
  for (const { name, qty = 1 } of items) {
    await page.getByRole("button", { name: `Add ${name} to cart` }).click();
    for (let i = 1; i < qty; i++) await page.getByRole("button", { name: `Add one more ${name}` }).click();
  }
  await page.getByRole("link", { name: /View cart/ }).click();
  await expect(page).toHaveURL(/\/cart$/);
}

export async function placeOrder(page: Page): Promise<number> {
  await page.getByRole("button", { name: /Place Order/ }).click();
  await expect(page).toHaveURL(/\/order\/[A-Za-z0-9_-]{22}$/);
  const token = await page.getByTestId("token").innerText();
  return Number(token.replace("#", ""));
}

export const api = (path: string) => `${BASE_URL}${path}`;

/** Measures horizontal overflow and controls smaller than 44x44 CSS px (same rule as the audit). */
export async function layoutProblems(page: Page) {
  return page.evaluate(() => {
    const vw = window.innerWidth;
    const visible = (el: Element) => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none";
    };
    const small = [...document.querySelectorAll<HTMLElement>("button, a[href], select, textarea, input:not([type=hidden]), [role=tab], [role=switch]")]
      .filter(visible)
      .filter((el) => !el.closest("nextjs-portal"))
      .map((el) => {
        const box = (el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio") && el.closest("label") ? el.closest("label")! : el).getBoundingClientRect();
        return { el, w: box.width, h: box.height };
      })
      .filter(({ w, h }) => w < 44 || h < 44)
      .map(({ el, w, h }) => `${el.tagName.toLowerCase()}[${(el.getAttribute("aria-label") || el.textContent || "").trim().slice(0, 24)}] ${Math.round(w)}x${Math.round(h)}`);
    return { hScroll: document.documentElement.scrollWidth > vw, small };
  });
}
