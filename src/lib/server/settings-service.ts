import { z } from "zod";
import type { DbClient } from "./db";
import { apiNotFound, apiSuccess, apiUnauthorized, apiValidationError, routeError } from "./http";
import { readJson, stringParam, validationResponse } from "./request-utils";
import { headerOf, parseJson, rowsOf, type DbRow } from "./sql-utils";

const scopes: Record<string, string> = {
  site: "site_settings",
  seo: "seo_settings",
  theme: "theme_settings",
};

const settingSchema = z.object({
  key: z.string().trim().min(1).max(191),
  value: z.unknown().refine((value) => value !== undefined, "Value is required"),
});

const bulkSchema = z.object({
  settings: z.array(settingSchema).min(1),
});

export type SettingsContext = {
  admin?: boolean;
  scope?: string;
  key?: string;
};

function scopeOf(request: Request, context: SettingsContext): string {
  return context.scope || stringParam(request, "scope", "site");
}

function parseValue(value: unknown): unknown {
  const parsed = parseJson(value);
  return parsed === null && value !== null && value !== undefined ? value : parsed;
}

export function createSettingsHandler(db: DbClient) {
  return async function settingsHandler(
    request: Request,
    context: SettingsContext,
  ): Promise<Response> {
    try {
      const scope = scopeOf(request, context);
      const table = scopes[scope];
      if (!table) return apiNotFound("Unknown settings scope");

      const method = request.method.toUpperCase();
      const key = context.key || stringParam(request, "key");

      if (method === "GET") {
        if (key) {
          const [result] = await db.execute<DbRow[]>(
            `SELECT key, value FROM ${table} WHERE key = ? LIMIT 1`,
            [key],
          );
          const row = rowsOf(result)[0];
          return apiSuccess(
            row
              ? { key: row.key, value: parseValue(row.value) }
              : { key, value: null },
          );
        }

        const [result] = await db.execute<DbRow[]>(
          `SELECT key, value FROM ${table} WHERE key != ? ORDER BY id ASC`,
          ["active_sessions"],
        );
        const data = rowsOf(result)
          .filter((row) => row.key !== "active_sessions")
          .map((row) => ({ key: row.key, value: parseValue(row.value) }));
        return apiSuccess(data);
      }

      if (!context.admin) return apiUnauthorized();

      if (method === "PATCH" || method === "PUT" || method === "POST") {
        const parsedBody = await readJson(request);
        if (!parsedBody.ok) return parsedBody.response;

        if (method === "POST") {
          const parsed = bulkSchema.safeParse(parsedBody.data);
          if (!parsed.success) return validationResponse(parsed.error);
          for (const setting of parsed.data.settings) {
            await db.execute(
              `INSERT INTO ${table} (key, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value)`,
              [setting.key, JSON.stringify(setting.value)],
            );
          }
          return apiSuccess({ success: true });
        }

        const parsed = settingSchema.safeParse(parsedBody.data);
        if (!parsed.success) return validationResponse(parsed.error);

        const { key: settingKey, value } = parsed.data;
        const json = JSON.stringify(value);
        const [result] = await db.execute(
          `INSERT INTO ${table} (key, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value)`,
          [settingKey, json],
        );
        if (!headerOf(result)) {
          return apiValidationError({ save: "Setting could not be saved" });
        }
        return apiSuccess({ key: settingKey, value });
      }

      return apiNotFound("Unsupported method");
    } catch (error) {
      if (error instanceof z.ZodError) return validationResponse(error);
      return routeError(error);
    }
  };
}
