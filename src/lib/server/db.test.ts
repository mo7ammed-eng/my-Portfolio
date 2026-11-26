import { describe, expect, it, vi } from "vitest";
import { createDbPool } from "./db";

describe("createDbPool", () => {
  it("creates a MySQL pool from DATABASE_URL", () => {
    const factory = vi.fn().mockReturnValue({ marker: "pool" });

    const pool = createDbPool(
      "mysql://user:pass@localhost:3306/portfolio",
      factory,
    );

    expect(pool).toEqual({ marker: "pool" });
    expect(factory).toHaveBeenCalledWith({
      host: "localhost",
      port: 3306,
      user: "user",
      password: "pass",
      database: "portfolio",
      waitForConnections: true,
      connectionLimit: 10,
    });
  });

  it("rejects non-MySQL URLs", () => {
    expect(() =>
      createDbPool(
        "postgres://user:pass@localhost:5432/portfolio",
        vi.fn(),
      ),
    ).toThrowError(/MySQL/i);
  });
});
