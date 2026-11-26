import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { createAdminGuard } from "@/lib/server/admin-guard";
import { createDbPool } from "@/lib/server/db";
import { rowsOf } from "@/lib/server/sql-utils";
import { readJson } from "@/lib/server/request-utils";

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
    user: row.user_name
      ? { id: row.user_id, name: row.user_name, email: row.user_email }
      : null,
    reason: row.reason,
    blocked_by: row.blocked_by,
    is_permanent: Boolean(row.is_permanent),
    is_active: Boolean(row.is_active),
    expires_at: row.expires_at instanceof Date ? row.expires_at.toISOString() : row.expires_at,
    unblocked_at: row.unblocked_at instanceof Date ? row.unblocked_at.toISOString() : row.unblocked_at,
    created_at: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at,
  };
}

export async function GET(request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!db) return NextResponse.json({ data: [] });

  const state = new URL(request.url).searchParams.get("state") || "active";
  const conditions = [];
  if (state !== "all") {
    conditions.push(state === "inactive" ? "bu.is_active = FALSE" : "bu.is_active = TRUE");
  }
  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";

  const [result] = await db.execute(
    `SELECT bu.*, u.name AS user_name, u.email AS user_email FROM blocked_users bu LEFT JOIN users u ON u.id = bu.user_id ${where} ORDER BY bu.created_at DESC`,
  );
  return NextResponse.json({ data: rowsOf(result).map(serialize) });
}

export async function POST(request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!db) return NextResponse.json({ error: "Service unavailable" }, { status: 503 });

  const parsed = await readJson(request);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data && typeof parsed.data === "object" && !Array.isArray(parsed.data) ? parsed.data : {};

  const userId = Number(body.user_id);
  const reason = body.reason ? String(body.reason) : null;
  const isPermanent = body.is_permanent ?? (body.expires_at ? false : true);
  const expiresAt = body.expires_at ? new Date(body.expires_at) : null;

  if (!userId) return NextResponse.json({ error: "Validation failed" }, { status: 422 });

  await db.execute(
    "INSERT INTO blocked_users (user_id, reason, blocked_by, is_permanent, expires_at, is_active, created_at, updated_at) VALUES (?, ?, NULL, ?, ?, TRUE, NOW(), NOW()) ON DUPLICATE KEY UPDATE reason = VALUES(reason), is_permanent = VALUES(is_permanent), expires_at = VALUES(expires_at), is_active = TRUE, unblocked_at = NULL",
    [userId, reason, Boolean(isPermanent), expiresAt],
  );

  const [rows] = await db.execute(
    "SELECT bu.*, u.name AS user_name, u.email AS user_email FROM blocked_users bu LEFT JOIN users u ON u.id = bu.user_id WHERE bu.user_id = ? LIMIT 1",
    [userId],
  );
  const row = rowsOf(rows)[0];
  return NextResponse.json({ blocked_user: serialize(row) }, { status: 201 });
}