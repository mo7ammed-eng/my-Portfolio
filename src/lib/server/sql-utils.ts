import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import type { SqlValue } from "./db";

export type DbRow = RowDataPacket & Record<string, unknown>;

export function rowsOf(value: unknown): DbRow[] {
  if (!Array.isArray(value)) return [];
  if (value.every(Array.isArray)) return value.flat() as DbRow[];
  return value as DbRow[];
}

export function headerOf(value: unknown): ResultSetHeader {
  return value as ResultSetHeader;
}

export function parseJson(value: unknown): unknown {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

export function toBoolean(value: unknown): boolean {
  return value === true || value === 1 || value === "1";
}

export function toDbValue(
  value: unknown,
  type: "string" | "number" | "boolean" | "json" | "date" | "raw",
): SqlValue {
  if (value === undefined || value === null) return null;
  if (type === "boolean") return toBoolean(value) ? 1 : 0;
  if (type === "number") {
    const number = Number(value);
    return Number.isFinite(number) ? number : 0;
  }
  if (type === "json") {
    if (typeof value === "string") {
      try {
        return JSON.stringify(JSON.parse(value));
      } catch {
        return JSON.stringify(value);
      }
    }
    return JSON.stringify(value);
  }
  if (type === "date") return String(value);
  if (type === "raw") return value as SqlValue;
  return String(value);
}

export function insertRecord(
  execute: (
    sql: string,
    values?: SqlValue[],
  ) => Promise<[unknown, unknown]>,
  table: string,
  values: Record<string, SqlValue>,
): Promise<[unknown, unknown]> {
  const columns = Object.keys(values);
  const placeholders = columns.map(() => "?").join(", ");
  return execute(
    `INSERT INTO ${table} (${columns.join(", ")}) VALUES (${placeholders})`,
    columns.map((column) => values[column]),
  );
}

export function updateRecord(
  execute: (
    sql: string,
    values?: SqlValue[],
  ) => Promise<[unknown, unknown]>,
  table: string,
  values: Record<string, SqlValue>,
  where: string,
  whereValues: SqlValue[],
): Promise<[unknown, unknown]> {
  const columns = Object.keys(values);
  const assignments = columns.map((column) => `${column} = ?`).join(", ");
  return execute(
    `UPDATE ${table} SET ${assignments} WHERE ${where}`,
    [...columns.map((column) => values[column]), ...whereValues],
  );
}

export function paginate(values: Record<string, string | undefined>, fallback = 25) {
  const page = Math.max(1, Number(values.page) || 1);
  const perPage = Math.min(
    100,
    Math.max(1, Number(values.per_page) || fallback),
  );

  return { page, perPage, offset: (page - 1) * perPage };
}

export function paginationMeta(total: number, page: number, perPage: number) {
  return {
    current_page: page,
    last_page: Math.max(1, Math.ceil(total / perPage)),
    per_page: perPage,
    total,
  };
}
