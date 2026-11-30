import { describe, expect, it } from "vitest";
import { parseEnv } from "@/lib/server/env";

const valid = {
  DATABASE_URL: "postgresql://u@localhost:5432/db",
  AUTH_SECRET: "x".repeat(32),
  PUBLIC_BASE_URL: "http://localhost:3000",
};

describe("parseEnv", () => {
  it("accepts a valid config and applies defaults", () => {
    expect(parseEnv(valid).UPLOAD_DIR).toBe("./uploads");
  });
  it("rejects a short AUTH_SECRET", () => {
    expect(() => parseEnv({ ...valid, AUTH_SECRET: "short" })).toThrow(/AUTH_SECRET/);
  });
  it("rejects a missing DATABASE_URL", () => {
    expect(() => parseEnv({ ...valid, DATABASE_URL: undefined })).toThrow(/DATABASE_URL/);
  });
  it("rejects an invalid PUBLIC_BASE_URL", () => {
    expect(() => parseEnv({ ...valid, PUBLIC_BASE_URL: "not a url" })).toThrow(/PUBLIC_BASE_URL/);
  });
});
