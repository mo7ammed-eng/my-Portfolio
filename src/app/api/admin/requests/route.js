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

export async function GET(request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!db) return NextResponse.json({ data: [], meta: { total: 0, page: 1, per_page: 25 } });

  const url = new URL(request.url);
  const page = Math.max(1, Number(url.searchParams.get("page") || 1));
  const perPage = Math.min(100, Math.max(1, Number(url.searchParams.get("per_page") || 25)));
  const source = url.searchParams.get("source");
  const status = url.searchParams.get("status");
  const q = (url.searchParams.get("q") || "").trim();

  const conditions = [];
  const values = [];
  if (source) { conditions.push("source = ?"); values.push(source); }
  if (status) { conditions.push("status = ?"); values.push(Number(status)); }
  if (q) {
    conditions.push("(path LIKE ? OR ip LIKE ? OR client_identifier LIKE ?)");
    values.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }
  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";

  const [countResult] = await db.execute(`SELECT COUNT(*) AS total FROM request_activities ${where}`, values);
  const total = Number(rowsOf(countResult)[0]?.total || 0);

  const offset = (page - 1) * perPage;
  const [result] = await db.execute(
    `SELECT ra.*, ac.name AS client_name, vs.device_type, vs.browser, vs.country FROM request_activities ra LEFT JOIN api_clients ac ON ac.id = ra.api_client_id LEFT JOIN visitor_sessions vs ON vs.id = ra.visitor_session_id ${where} ORDER BY ra.created_at DESC LIMIT ? OFFSET ?`,
    [...values, perPage, offset],
  );

  const data = rowsOf(result).map((r) => ({
    id: r.id,
    source: r.source,
    client: r.client_name ?? r.client_identifier,
    method: r.method,
    path: r.path ? `/${r.path}` : null,
    status: r.status,
    duration_ms: r.duration_ms,
    ip: r.ip,
    device: r.device_type,
    browser: r.browser,
    country: r.country,
    created_at: r.created_at instanceof Date ? r.created_at.toISOString() : r.created_at,
  }));

  return NextResponse.json({
    data,
    meta: { total, page, per_page: perPage, last_page: Math.max(1, Math.ceil(total / perPage)) },
  });
}