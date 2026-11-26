import { z } from "zod";
import { apiValidationError } from "./http";

export type JsonRead =
  | { ok: true; data: unknown }
  | { ok: false; response: Response };

export async function readJson(request: Request): Promise<JsonRead> {
  try {
    return { ok: true, data: await request.json() };
  } catch {
    return {
      ok: false,
      response: apiValidationError({ body: "Invalid JSON body" }, "Invalid JSON"),
    };
  }
}

export function validationResponse(error: z.ZodError): Response {
  const errors: Record<string, string> = {};
  for (const issue of error.issues) {
    const path = issue.path.join(".") || "body";
    if (!errors[path]) errors[path] = issue.message;
  }
  return apiValidationError(errors);
}

export function parsePositiveId(value: string | undefined): number | null {
  if (!value || !/^\d+$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

export function stringParam(
  request: Request,
  name: string,
  fallback = "",
): string {
  return new URL(request.url).searchParams.get(name) ?? fallback;
}

export function boolParam(request: Request, name: string): boolean {
  const value = stringParam(request, name).toLowerCase();
  return value === "1" || value === "true";
}
