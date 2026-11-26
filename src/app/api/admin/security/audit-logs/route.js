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
  const action = url.searchParams.get("action");
  const adminId = url.searchParams.get("admin_id");
  const targetType = url.searchParams.get("target_type");

  const conditions = [];
  const values = [];
  if (action) { conditions.push("action LIKE ?"); values.push(`%${action}%`); }
  if (adminId) { conditions.push("admin_id = ?"); values.push(Number(adminId)); }
  if (targetType) { conditions.push("target_type = ?"); values.push(targetType); }
  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";

  const [result] = await db.execute(
    `SELECT al.*, u.name AS admin_name FROM audit_logs al LEFT JOIN users u ON u.id = al.admin_id ${where} ORDER BY al.created_at DESC LIMIT 30`,
    values,
  );
  const data = rowsOf(result).map((r) => ({
    id: r.id,
    admin_id: r.admin_id,
    admin: r.admin_name ?? null,
    action: r.action,
    target_type: r.target_type,
    target_id: r.target_id,
    description: r.description,
    metadata: r.metadata ? (typeof r.metadata === "string" ? JSON.parse(r.metadata) : r.metadata) : null,
    ip: r.ip,
    created_at: r.created_at instanceof Date ? r.created_at.toISOString() : r.created_at,
  }));
  return NextResponse.json({ data });
}