import { SignJWT } from "jose";
import { describe, expect, it } from "vitest";
import { createAdminToken, verifyAdminToken } from "./auth";

const secret = "0123456789abcdef0123456789abcdef";

async function signPayload(payload: Record<string, unknown>) {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setExpirationTime("1h")
    .sign(new TextEncoder().encode(secret));
}

describe("admin token verification", () => {
  it("accepts tokens with the admin claim", async () => {
    const token = await createAdminToken("admin@example.com", secret);

    await expect(verifyAdminToken(token, secret)).resolves.toMatchObject({
      admin: true,
      email: "admin@example.com",
    });
  });

  it("rejects authenticated tokens without the admin claim", async () => {
    const token = await signPayload({ email: "user@example.com" });

    await expect(verifyAdminToken(token, secret)).rejects.toThrowError(/admin/i);
  });

  it("rejects expired tokens", async () => {
    const token = await new SignJWT({ admin: true, email: "admin@example.com" })
      .setProtectedHeader({ alg: "HS256" })
      .setExpirationTime("1s")
      .sign(new TextEncoder().encode(secret));
    await new Promise((resolve) => setTimeout(resolve, 1100));

    await expect(verifyAdminToken(token, secret)).rejects.toThrow();
  });

  it("rejects tokens signed with a different secret", async () => {
    const token = await signPayload({ admin: true, email: "admin@example.com" });

    await expect(
      verifyAdminToken(token, "fedcba9876543210fedcba9876543210"),
    ).rejects.toThrow();
  });
});
