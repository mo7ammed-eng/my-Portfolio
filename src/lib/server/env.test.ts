import { describe, expect, it } from "vitest";
import { parseServerEnv } from "./env";

const validEnv = {
  JWT_SECRET: "0123456789abcdef0123456789abcdef",
  DATABASE_URL: "mysql://user:pass@localhost:3306/portfolio",
  ADMIN_EMAIL: "Admin@Example.com",
  NEXT_PUBLIC_SITE_URL: "https://mohammedwaleed.dev/",
};

describe("parseServerEnv", () => {
  it("rejects a JWT secret shorter than 32 characters", () => {
    expect(() =>
      parseServerEnv({
        ...validEnv,
        JWT_SECRET: "short",
      }),
    ).toThrowError(/JWT_SECRET/i);
  });

  it("normalizes admin email and site URL", () => {
    const env = parseServerEnv(validEnv);

    expect(env.adminEmail).toBe("admin@example.com");
    expect(env.siteUrl).toBe("https://mohammedwaleed.dev");
  });
});
