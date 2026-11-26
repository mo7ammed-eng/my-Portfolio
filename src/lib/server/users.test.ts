import { describe, expect, it, vi } from "vitest";
import { createUserRepository } from "./users";

function makeDb(rows: unknown[]) {
  return {
    execute: vi.fn().mockResolvedValue([rows, []]),
  };
}

describe("createUserRepository", () => {
  it("finds only admin users with a parameterized email lookup", async () => {
    const db = makeDb([
      {
        id: 1,
        email: "admin@example.com",
        password: "hashed-password",
        is_admin: 1,
      },
    ]);

    const user = await createUserRepository(db).findByEmail("Admin@Example.com");

    expect(user).toEqual({
      id: 1,
      email: "admin@example.com",
      passwordHash: "hashed-password",
      isAdmin: true,
    });
    const [sql, values] = vi.mocked(db.execute).mock.calls[0];
    expect(sql).toContain("is_admin = TRUE");
    expect(values).toEqual(["admin@example.com"]);
  });

  it("returns null when no admin matches", async () => {
    const db = makeDb([]);

    await expect(
      createUserRepository(db).findByEmail("missing@example.com"),
    ).resolves.toBeNull();
  });
});
