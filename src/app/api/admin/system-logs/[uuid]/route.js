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

export async function GET(request, { params }) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!db) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { uuid } = await params;

  const [result] = await db.execute("SELECT * FROM system_logs WHERE uuid = ? LIMIT 1", [uuid]);
  const row = rowsOf(result)[0];
  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });

  return NextResponse.json({
    log: {
      id: row.id,
      uuid: row.uuid,
      level: row.level,
      category: row.category,
      message: row.message,
      exception_class: row.exception_class,
      stack_trace: row.stack_trace,
      source: row.source,
      request_url: row.request_url,
      http_method: row.http_method,
      http_status: row.http_status,
      user_id: row.user_id,
      ip: row.ip,
      user_agent: row.user_agent,
      context: row.context ? (typeof row.context === "string" ? JSON.parse(row.context) : row.context) : null,
      occurred_at: row.occurred_at instanceof Date ? row.occurred_at.toISOString() : row.occurred_at,
      created_at: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at,
    },
  });
}