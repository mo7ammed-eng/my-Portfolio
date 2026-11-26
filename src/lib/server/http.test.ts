import { describe, expect, it } from "vitest";
import { apiError, apiSuccess, routeError } from "./http";

describe("api responses", () => {
  it("returns the stable error envelope", async () => {
    const response = apiError("NOT_FOUND", "Resource not found", 404);

    expect(response.status).toBe(404);
    expect(response.headers.get("content-type")).toBe("application/json");
    expect(await response.json()).toEqual({
      error: "Resource not found",
      code: "NOT_FOUND",
    });
  });

  it("returns success data with the requested status", async () => {
    const response = apiSuccess({ id: 7 }, 201);

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ id: 7 });
  });

  it("does not leak unknown error details", async () => {
    const response = routeError(new Error("database password=secret"));

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      error: "Internal server error",
      code: "INTERNAL_ERROR",
    });
  });
});
