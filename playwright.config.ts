import { chromium, defineConfig } from "@playwright/test";
import { existsSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";

if (existsSync(".env")) process.loadEnvFile(".env");

export const E2E_PORT = Number(process.env.E2E_PORT ?? 3301);
export const BASE_URL = `http://localhost:${E2E_PORT}`;
export const ADMIN_EMAIL = "e2e-admin@example.com";
export const ADMIN_PASSWORD = "e2e-password-12345";

/** A dedicated database: e2e tests must never touch development data. */
export const E2E_DATABASE_URL =
  process.env.E2E_DATABASE_URL ?? (process.env.TEST_DATABASE_URL ?? "").replace(/_test(\b|\?)/, "_e2e$1");

if (!/_e2e\b/.test(E2E_DATABASE_URL)) {
  throw new Error("Set E2E_DATABASE_URL (or TEST_DATABASE_URL ending in _test) so a dedicated *_e2e database is used");
}

export const E2E_ENV = {
  DATABASE_URL: E2E_DATABASE_URL,
  PUBLIC_BASE_URL: BASE_URL,
  UPLOAD_DIR: path.join(os.tmpdir(), "qr-menu-e2e-uploads"),
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  TRUSTED_PROXY_HOPS: "0",
};

/**
 * Playwright wants one exact browser revision. If that isn't installed, reuse any Chromium already
 * in the Playwright cache instead of forcing a download (set E2E_CHROME_PATH to choose explicitly;
 * CI should simply run `npx playwright install chromium`).
 */
function chromiumPath(): string | undefined {
  if (process.env.E2E_CHROME_PATH) return process.env.E2E_CHROME_PATH;
  if (existsSync(chromium.executablePath())) return undefined; // default install is fine
  const caches = [path.join(os.homedir(), "Library/Caches/ms-playwright"), path.join(os.homedir(), ".cache/ms-playwright")];
  for (const dir of caches) {
    if (!existsSync(dir)) continue;
    for (const rev of readdirSync(dir).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse()) {
      for (const rel of [
        "chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing",
        "chrome-mac-x64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing",
        "chrome-linux/chrome",
        "chrome-linux64/chrome",
      ]) {
        const candidate = path.join(dir, rev, rel);
        if (existsSync(candidate)) return candidate;
      }
    }
  }
  return undefined;
}

const executablePath = chromiumPath();

export default defineConfig({
  testDir: "tests/e2e",
  testMatch: "**/*.spec.ts",
  globalSetup: "./tests/e2e/global-setup.ts",
  fullyParallel: false,
  workers: 1, // tests share one database and one shop
  retries: process.env.CI ? 1 : 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: [["list"]],
  use: {
    baseURL: BASE_URL,
    trace: "retain-on-failure",
    launchOptions: executablePath ? { executablePath } : {},
  },
  webServer: {
    // Production build, same as what ships. `npm run test:e2e` builds first.
    command: `npx next start -p ${E2E_PORT}`,
    // /admin/login does not touch the database, so it is up before globalSetup has prepared it
    url: `${BASE_URL}/admin/login`,
    env: { ...process.env, ...E2E_ENV } as Record<string, string>,
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
