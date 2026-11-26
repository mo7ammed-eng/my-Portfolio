import { describe, expect, it, vi } from "vitest";
import { createSettingsHandler } from "./settings-service";

type Execute = ReturnType<typeof vi.fn>;

function makeDb(...results: unknown[]) {
  const execute = vi.fn();
  results.forEach((result) => execute.mockResolvedValueOnce([result, []]));
  return { execute } as unknown as Parameters<typeof createSettingsHandler>[0] & {
    execute: Execute;
  };
}

function request(path: string, init?: RequestInit) {
  return new Request(`https://mohammedwaleed.dev${path}`, init);
}

describe("createSettingsHandler", () => {
  it("reads public settings without exposing active sessions", async () => {
    const db = makeDb([
      [
        { key: "site_identity", value: '{"name":"MW"}' },
        { key: "active_sessions", value: "[]" },
      ],
    ]);
    const response = await createSettingsHandler(db)(
      request("/api/settings?scope=site"),
      {},
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual([
      { key: "site_identity", value: { name: "MW" } },
    ]);
    const [sql] = db.execute.mock.calls[0];
    expect(sql).toContain("key != ?");
    expect(db.execute.mock.calls[0][1]).toContain("active_sessions");
  });

  it("returns a single value in the legacy shape", async () => {
    const db = makeDb([{ key: "site_identity", value: '{"name":"MW"}' }]);
    const response = await createSettingsHandler(db)(
      request("/api/settings?key=site_identity"),
      {},
    );

    expect(await response.json()).toEqual({
      key: "site_identity",
      value: { name: "MW" },
    });
  });

  it("requires admin for writes and validates the payload", async () => {
    const db = makeDb();
    const response = await createSettingsHandler(db)(
      request("/api/settings", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ key: "", value: {} }),
      }),
      { admin: true },
    );

    expect(response.status).toBe(422);
    expect(db.execute).not.toHaveBeenCalled();
  });

  it("upserts JSON values on allowlisted tables", async () => {
    const db = makeDb({ affectedRows: 1 });
    const response = await createSettingsHandler(db)(
      request("/api/settings?scope=theme", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ key: "palette", value: { primary: "#ff6b1a" } }),
      }),
      { admin: true },
    );

    expect(response.status).toBe(200);
    const [sql, values] = db.execute.mock.calls[0];
    expect(sql).toContain("INSERT INTO theme_settings");
    expect(values).toEqual(["palette", '{"primary":"#ff6b1a"}']);
  });
});
