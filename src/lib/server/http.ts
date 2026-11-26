import { z } from "zod";

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

export function apiError(
  code: string,
  message: string,
  status: number,
  details?: Record<string, unknown>,
): Response {
  return json(
    details ? { error: message, code, ...details } : { error: message, code },
    status,
  );
}

export function apiValidationError(
  errors: Record<string, string>,
  message = "Validation failed",
): Response {
  return apiError("VALIDATION_ERROR", message, 422, { message, errors });
}

export function apiSuccess(data: unknown, status = 200): Response {
  return json(data, status);
}

export function apiNotFound(message = "Resource not found"): Response {
  return apiError("NOT_FOUND", message, 404);
}

export function apiUnauthorized(message = "Unauthorized"): Response {
  return apiError("UNAUTHORIZED", message, 401);
}

export function apiForbidden(message = "Forbidden"): Response {
  return apiError("FORBIDDEN", message, 403);
}

export function apiServiceUnavailable(message = "Service unavailable"): Response {
  return apiError("SERVICE_UNAVAILABLE", message, 503);
}

export function routeError(error: unknown): Response {
  if (error instanceof z.ZodError) {
    return apiError(
      "VALIDATION_ERROR",
      error.issues[0]?.message ?? "Invalid request",
      400,
    );
  }

  return apiError("INTERNAL_ERROR", "Internal server error", 500);
}
