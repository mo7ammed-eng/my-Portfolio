import { describe, expect, it, vi } from "vitest";
import { createAnalyticsHandler } from "./analytics-service";

type Execute = ReturnType<typeof vi.fn>;

function makeDb(...results: unknown[]) {
  const execute = vi.fn();
  results.forEach((result) => execute.mockResolvedValueOnce([result, []]));
  return {
    execute,
  } as unknown as Parameters<typeof createAnalyticsHandler>[0] & {
    execute: Execute;
  };
}

function request(path: string, init?: RequestInit) {
  return new Request(`https://mohammedwaleed.dev${path}`, init);
}

describe("createAnalyticsHandler", () => {
  it("records a visit with parameterized values", async () => {
    const db = makeDb({ affectedRows: 1 });
    const response = await createAnalyticsHandler(db)(
      request("/api/analytics/visit", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-real-ip": "203.0.113.4",
        },
        body: JSON.stringify({ page: "/about", referrer: "", source: "direct" }),
      }),
      { type: "visit" },
    );

    expect(response.status).toBe(200);
    expect(db.execute.mock.calls[0][0]).toContain("INSERT INTO visits");
    expect(db.execute.mock.calls[0][1]).toContain("/about");
  });

  it("validates click payloads", async () => {
    const db = makeDb();
    const response = await createAnalyticsHandler(db)(
      request("/api/analytics/click", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ label: 5 }),
      }),
      { type: "click" },
    );

    expect(response.status).toBe(422);
    expect(db.execute).not.toHaveBeenCalled();
  });

  it("keeps public stats limited to aggregate fields", async () => {
    const db = makeDb(
      [{ total: 4 }],
      [{ label: "Open Source Repository", total: 3 }],
    );
    const response = await createAnalyticsHandler(db)(
      request("/api/analytics/stats"),
      { type: "stats" },
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.totalVisits).toBe(4);
    expect(body.clicksByLabel).toEqual([
      { _id: "Open Source Repository", count: 3 },
    ]);
    expect(body).not.toHaveProperty("recentVisits");
  });

  it("requires admin for full stats", async () => {
    const db = makeDb();
    const response = await createAnalyticsHandler(db)(
      request("/api/analytics/stats"),
      { type: "stats", admin: false, requireAdmin: true },
    );

    expect(response.status).toBe(401);
    expect(db.execute).not.toHaveBeenCalled();
  });
});
