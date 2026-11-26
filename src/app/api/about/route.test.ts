import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route";
import { createContentHandler } from "@/lib/server/content-service";

vi.mock("@/lib/server/content-service", () => ({
  createContentHandler: vi.fn(),
}));

vi.mock("@/lib/server/db", () => ({
  createDbPool: vi.fn(),
}));

const handler = vi.fn<(request: Request, context: { resource: string }) => Promise<Response>>();

describe("GET /api/about", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(createContentHandler).mockReturnValue(handler);
    handler.mockResolvedValue(
      new Response(JSON.stringify({ id: 1, label: "About" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
  });

  it("delegates to the content handler with resource about", async () => {
    const response = await GET(new Request("http://localhost:3000/api/about"));

    expect(createContentHandler).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledWith(expect.anything(), { resource: "about" });
    expect(response.status).toBe(200);
  });
});
