import { SignJWT } from "jose";
import { describe, expect, it } from "vitest";
import { createAdminGuard } from "./admin-guard";
import { createAdminToken } from "./auth";

const secret = "0123456789abcdef0123456789abcdef";

describe("createAdminGuard", () => {
  it("allows tokens with the admin claim", async () => {
    const token = await createAdminToken("admin@example.com", secret);
    const guard = createAdminGuard({ jwtSecret: secret, getToken: () => token });

    await expect(guard()).resolves.toBe(true);
  });

  it("rejects tokens without the admin claim", async () => {
    const token = await new SignJWT({ email: "user@example.com" })
      .setProtectedHeader({ alg: "HS256" })
      .setExpirationTime("1h")
      .sign(new TextEncoder().encode(secret));
    const guard = createAdminGuard({ jwtSecret: secret, getToken: () => token });

    await expect(guard()).resolves.toBe(false);
  });

  it("rejects missing tokens", async () => {
    const guard = createAdminGuard({
      jwtSecret: secret,
      getToken: () => undefined,
    });

    await expect(guard()).resolves.toBe(false);
  });
});
