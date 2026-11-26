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
  if (!db) return NextResponse.json({ data: [] });

  const url = new URL(request.url);
  const type = url.searchParams.get("type");
  const severity = url.searchParams.get("severity");
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");

  const conditions = [];
  const values = [];
  if (type) { conditions.push("type = ?"); values.push(type); }
  if (severity) { conditions.push("severity = ?"); values.push(severity); }
  if (from) { conditions.push("created_at >= ?"); values.push(from); }
  if (to) { conditions.push("created_at <= ?"); values.push(to); }
  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";

  const [result] = await db.execute(
    `SELECT * FROM security_events ${where} ORDER BY created_at DESC LIMIT 25`,
    values,
  );
  const data = rowsOf(result).map((r) => ({
    id: r.id,
    type: r.type,
    severity: r.severity,
    description: r.description,
    ip: r.ip,
    user_id: r.user_id,
    admin_id: r.admin_id,
    metadata: r.metadata ? (typeof r.metadata === "string" ? JSON.parse(r.metadata) : r.metadata) : null,
    created_at: r.created_at instanceof Date ? r.created_at.toISOString() : r.created_at,
  }));
  return NextResponse.json({ data });
}