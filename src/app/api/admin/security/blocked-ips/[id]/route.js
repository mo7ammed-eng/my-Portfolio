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
    ip: row.ip,
    reason: row.reason,
    blocked_by: row.blocked_by,
    blocked_by_name: row.blocked_by_name ?? null,
    is_permanent: Boolean(row.is_permanent),
    is_active: Boolean(row.is_active),
    expires_at: row.expires_at instanceof Date ? row.expires_at.toISOString() : row.expires_at,
    unblocked_at: row.unblocked_at instanceof Date ? row.unblocked_at.toISOString() : row.unblocked_at,
    created_at: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at,
  };
}

export async function DELETE(request, { params }) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!db) return NextResponse.json({ error: "Service unavailable" }, { status: 503 });
  const { id } = await params;

  await db.execute("UPDATE blocked_ips SET is_active = FALSE, unblocked_at = NOW() WHERE id = ?", [Number(id)]);

  const [rows] = await db.execute("SELECT bi.*, u.name AS blocked_by_name FROM blocked_ips bi LEFT JOIN users u ON u.id = bi.blocked_by WHERE bi.id = ? LIMIT 1", [Number(id)]);
  const row = rowsOf(rows)[0];
  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ blocked_ip: serialize(row) });
}