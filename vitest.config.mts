import { defineConfig } from "vitest/config";
import path from "node:path";
import { existsSync } from "node:fs";
import os from "node:os";

// Node's built-in .env loader (no extra dependency); existing env wins.
if (existsSync(".env")) process.loadEnvFile(".env");

export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname) } },
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
    globalSetup: ["tests/helpers/global-setup.ts"],
    // DB tests only ever see the *_test database URL
    env: {
      TEST_DATABASE_URL: process.env.TEST_DATABASE_URL ?? "",
      // App code under test (lib/server/db.ts) is pointed at the test DB
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? "",
      AUTH_SECRET: "test-secret-test-secret-test-secret-1234",
      PUBLIC_BASE_URL: "http://localhost:3300",
      UPLOAD_DIR: path.join(os.tmpdir(), "qr-menu-test-uploads"),
    },
    fileParallelism: false,
  },
});
