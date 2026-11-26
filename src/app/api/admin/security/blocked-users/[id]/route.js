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
    user_id: row.user_id,
    user: row.user_name ? { id: row.user_id, name: row.user_name, email: row.user_email } : null,
    reason: row.reason,
    blocked_by: row.blocked_by,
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

  await db.execute("UPDATE blocked_users SET is_active = FALSE, unblocked_at = NOW() WHERE id = ?", [Number(id)]);

  const [rows] = await db.execute(
    "SELECT bu.*, u.name AS user_name, u.email AS user_email FROM blocked_users bu LEFT JOIN users u ON u.id = bu.user_id WHERE bu.id = ? LIMIT 1",
    [Number(id)],
  );
  const row = rowsOf(rows)[0];
  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ blocked_user: serialize(row) });
}