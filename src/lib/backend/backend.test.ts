import { describe, expect, it, afterEach } from "vitest";
import { getBackendDriver, getBackendConfig, validateBackendConfig, validateLaravelApiUrl } from "./config";

describe("backend driver selection", () => {
  const original = { ...process.env };

  afterEach(() => {
    process.env = { ...original };
  });

  it("defaults to node", () => {
    delete process.env.BACKEND_DRIVER;
    expect(getBackendDriver()).toBe("node");
  });

  it("selects laravel", () => {
    process.env.BACKEND_DRIVER = "laravel";
    process.env.LARAVEL_API_URL = "https://example.com/api";
    expect(getBackendDriver()).toBe("laravel");
  });

  it("rejects invalid driver", () => {
    process.env.BACKEND_DRIVER = "foo";
    expect(() => getBackendDriver()).toThrow();
  });

  it("requires LARAVEL_API_URL for laravel", () => {
    process.env.BACKEND_DRIVER = "laravel";
    delete process.env.LARAVEL_API_URL;
    expect(() => getBackendConfig()).toThrow();
  });

  it("validates node config without laravel url", () => {
    process.env.BACKEND_DRIVER = "node";
    delete process.env.LARAVEL_API_URL;
    expect(() => validateBackendConfig()).not.toThrow();
  });
});

describe("laravel url validation", () => {
  const original = { ...process.env };
  afterEach(() => { process.env = { ...original }; });

  it("accepts https url", () => {
    expect(validateLaravelApiUrl("https://example.com/api")).toBe("https://example.com/api");
  });

  it("rejects non-http protocols", () => {
    expect(() => validateLaravelApiUrl("ftp://example.com/api")).toThrow();
  });

  it("rejects credentials", () => {
    expect(() => validateLaravelApiUrl("https://user:pass@example.com/api")).toThrow();
  });

  it("rejects private host in production", () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    delete process.env.LARAVEL_ALLOW_PRIVATE;
    expect(() => validateLaravelApiUrl("http://127.0.0.1:8000/api")).toThrow();
  });

  it("allows private host when permitted", () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    process.env.LARAVEL_ALLOW_PRIVATE = "true";
    expect(validateLaravelApiUrl("http://127.0.0.1:8000/api")).toBe("http://127.0.0.1:8000/api");
  });
});