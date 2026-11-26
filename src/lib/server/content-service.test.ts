import { describe, expect, it, vi } from "vitest";
import { createContentHandler } from "./content-service";

type Execute = ReturnType<typeof vi.fn>;

function makeDb(...results: unknown[]) {
  const execute = vi.fn();
  results.forEach((result) => execute.mockResolvedValueOnce([result, []]));
  return { execute } as unknown as Parameters<typeof createContentHandler>[0] & {
    execute: Execute;
  };
}

function request(path: string, init?: RequestInit) {
  return new Request(`https://mohammedwaleed.dev${path}`, init);
}

describe("createContentHandler", () => {
  it("lists only public projects and parameterizes category", async () => {
    const db = makeDb([{ id: 7, title: "Site", visible: 1, category: "Web" }]);
    const response = await createContentHandler(db)(
      request("/api/works?category=Web"),
      { resource: "works" },
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual([
      { id: 7, title: "Site", visible: true, category: "Web" },
    ]);
    const [sql, values] = db.execute.mock.calls[0];
    expect(sql).toContain("visible = TRUE");
    expect(sql).toContain("category = ?");
    expect(values).toEqual(["Web"]);
  });

  it("ignores all=true for anonymous callers", async () => {
    const db = makeDb([{ id: 1, visible: 0 }]);
    const response = await createContentHandler(db)(
      request("/api/works?all=true"),
      { resource: "works" },
    );

    expect(response.status).toBe(200);
    const [sql] = db.execute.mock.calls[0];
    expect(sql).toContain("visible = TRUE");
  });

  it("returns 404 for hidden public detail records", async () => {
    const db = makeDb([]);
    const response = await createContentHandler(db)(request("/api/works/9"), {
      resource: "works",
      id: "9",
    });

    expect(response.status).toBe(404);
  });

  it("validates admin input before writing", async () => {
    const db = makeDb();
    const response = await createContentHandler(db)(
      request("/api/admin/content/hero", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ label: "" }),
      }),
      { resource: "hero", admin: true },
    );

    expect(response.status).toBe(422);
    expect(db.execute).not.toHaveBeenCalled();
  });

  it("inserts allowlisted admin input with serialized JSON", async () => {
    const db = makeDb({ insertId: 12, affectedRows: 1 });
    const response = await createContentHandler(db)(
      request("/api/admin/content/about", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          label: "About",
          heading_line1: "A",
          heading_line2: "B",
          heading_line3: "C",
          bio: ["one", "two"],
        }),
      }),
      { resource: "about", admin: true },
    );

    expect(response.status).toBe(201);
    const [sql, values] = db.execute.mock.calls[0];
    expect(sql).toContain("INSERT INTO about_sections");
    expect(values).toContain('["one","two"]');
  });

  it("requires admin for mutations", async () => {
    const db = makeDb();
    const response = await createContentHandler(db)(
      request("/api/hero", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ label: "x", ghost_line: "y", name_line: "z" }),
      }),
      { resource: "hero" },
    );

    expect(response.status).toBe(401);
    expect(db.execute).not.toHaveBeenCalled();
  });
});
