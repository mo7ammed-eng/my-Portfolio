import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { createAdminGuard } from "@/lib/server/admin-guard";
import { createDbPool } from "@/lib/server/db";
import { rowsOf } from "@/lib/server/sql-utils";

export const dynamic = "force-dynamic";

const db = process.env.DATABASE_URL ? createDbPool(process.env.DATABASE_URL) : null;
const isAdmin = createAdminGuard({
  jwtSecret: process.env.JWT_SECRET || "",
  getToken: async () => (await cookies()).get("admin_token")?.value,
});

function serialize(row) {
  return {
    id: row.id,
    uuid: row.uuid,
    level: row.level,
    category: row.category,
    message: row.message,
    exception_class: row.exception_class,
    source: row.source,
    request_url: row.request_url,
    http_method: row.http_method,
    http_status: row.http_status,
    user_id: row.user_id,
    ip: row.ip,
    occurred_at: row.occurred_at instanceof Date ? row.occurred_at.toISOString() : row.occurred_at,
    created_at: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at,
  };
}

export async function GET(request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!db) return NextResponse.json({ data: [], meta: { total: 0, page: 1, per_page: 25 } });

  const url = new URL(request.url);
  const page = Math.max(1, Number(url.searchParams.get("page") || 1));
  const perPage = Math.min(100, Math.max(1, Number(url.searchParams.get("per_page") || 25)));
  const level = url.searchParams.get("level");
  const category = url.searchParams.get("category");
  const q = url.searchParams.get("q");

  const conditions = [];
  const values = [];
  if (level) { conditions.push("level = ?"); values.push(level); }
  if (category) { conditions.push("category = ?"); values.push(category); }
  if (q) { conditions.push("message LIKE ?"); values.push(`%${q}%`); }
  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";

  const [countResult] = await db.execute(`SELECT COUNT(*) AS total FROM system_logs ${where}`, values);
  const total = Number(rowsOf(countResult)[0]?.total || 0);

  const offset = (page - 1) * perPage;
  const [result] = await db.execute(
    `SELECT * FROM system_logs ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
    [...values, perPage, offset],
  );
  const data = rowsOf(result).map(serialize);

  return NextResponse.json({
    data,
    meta: { total, page, per_page: perPage, last_page: Math.max(1, Math.ceil(total / perPage)) },
  });
}