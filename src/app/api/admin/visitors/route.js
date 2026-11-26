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
    session_key: row.session_key,
    ip: row.ip,
    country: row.country,
    city: row.city,
    browser: row.browser,
    browser_version: row.browser_version,
    os: row.os,
    device_type: row.device_type,
    is_bot: Boolean(row.is_bot),
    requests_count: row.requests_count,
    pages_count: row.pages_count,
    first_seen_at: row.first_seen_at instanceof Date ? row.first_seen_at.toISOString() : row.first_seen_at,
    last_activity_at: row.last_activity_at instanceof Date ? row.last_activity_at.toISOString() : row.last_activity_at,
  };
}

export async function GET(request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!db) return NextResponse.json({ data: [], meta: { total: 0, page: 1, per_page: 20 } });

  const url = new URL(request.url);
  const page = Math.max(1, Number(url.searchParams.get("page") || 1));
  const perPage = Math.min(100, Math.max(1, Number(url.searchParams.get("per_page") || 20)));
  const q = (url.searchParams.get("q") || "").trim();
  const device = (url.searchParams.get("device") || "").trim();
  const active = url.searchParams.get("active") === "1";

  const conditions = [];
  const values = [];
  if (q) {
    conditions.push("(ip LIKE ? OR city LIKE ? OR country LIKE ?)");
    values.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }
  if (device) {
    conditions.push("device_type = ?");
    values.push(device);
  }
  if (active) {
    conditions.push("last_activity_at >= DATE_SUB(NOW(), INTERVAL 5 MINUTE)");
  }
  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";

  const [countResult] = await db.execute(`SELECT COUNT(*) AS total FROM visitor_sessions ${where}`, values);
  const total = Number(rowsOf(countResult)[0]?.total || 0);

  const offset = (page - 1) * perPage;
  const [result] = await db.execute(
    `SELECT * FROM visitor_sessions ${where} ORDER BY last_activity_at DESC LIMIT ? OFFSET ?`,
    [...values, perPage, offset],
  );

  return NextResponse.json({
    data: rowsOf(result).map(serialize),
    meta: { total, page, per_page: perPage, last_page: Math.max(1, Math.ceil(total / perPage)) },
  });
}