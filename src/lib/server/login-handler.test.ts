import { describe, expect, it, vi } from "vitest";
import { createLoginHandler } from "./login-handler";
import { verifyAdminToken } from "./auth";

const secret = "0123456789abcdef0123456789abcdef";

type Deps = Parameters<typeof createLoginHandler>[0];

function makeDeps(overrides: Partial<Deps> = {}): Deps {
  return {
    jwtSecret: secret,
    findUserByEmail: vi.fn().mockResolvedValue({
      id: 1,
      email: "admin@example.com",
      passwordHash: "hash",
      isAdmin: true,
    }),
    verifyPassword: vi.fn().mockResolvedValue(true),
    isProduction: true,
    ...overrides,
  };
}

function makeRequest(body: unknown) {
  return new Request("https://mohammedwaleed.dev/api/admin/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("createLoginHandler", () => {
  it("rejects missing credentials", async () => {
    const deps = makeDeps();

    const response = await createLoginHandler(deps)(makeRequest({ email: "" }));

    expect(response.status).toBe(401);
    expect(deps.findUserByEmail).not.toHaveBeenCalled();
  });

  it("rejects a valid password for a non-admin account", async () => {
    const deps = makeDeps({
      findUserByEmail: vi.fn().mockResolvedValue({
        id: 2,
        email: "user@example.com",
        passwordHash: "hash",
        isAdmin: false,
      }),
    });

    const response = await createLoginHandler(deps)(
      makeRequest({ email: "user@example.com", password: "password" }),
    );

    expect(response.status).toBe(401);
    expect(deps.verifyPassword).not.toHaveBeenCalled();
  });

  it("sets a hardened cookie with a verified admin token", async () => {
    const deps = makeDeps();

    const response = await createLoginHandler(deps)(
      makeRequest({ email: "admin@example.com", password: "password" }),
    );
    const cookie = response.headers.get("set-cookie") || "";

    expect(response.status).toBe(200);
    expect(cookie).toContain("admin_token=");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("Secure");
    expect(cookie).toContain("SameSite=Strict");
    expect(cookie).toContain("Path=/");
    expect(cookie).toContain("Max-Age=604800");

    const token = cookie.match(/admin_token=([^;]+)/)?.[1] || "";
    await expect(verifyAdminToken(token, secret)).resolves.toMatchObject({
      admin: true,
      email: "admin@example.com",
    });
  });
});
