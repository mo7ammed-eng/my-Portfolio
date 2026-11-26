import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { createAdminGuard } from "@/lib/server/admin-guard";
import { createDbPool } from "@/lib/server/db";
import { rowsOf } from "@/lib/server/sql-utils";
import { createHash, randomBytes } from "node:crypto";

export const dynamic = "force-dynamic";

const db = process.env.DATABASE_URL ? createDbPool(process.env.DATABASE_URL) : null;
const isAdmin = createAdminGuard({
  jwtSecret: process.env.JWT_SECRET || "",
  getToken: async () => (await cookies()).get("admin_token")?.value,
});

function serialize(row) {
  let allowed = [];
  try {
    allowed = row.allowed_ips ? JSON.parse(row.allowed_ips) : [];
  } catch {
    allowed = [];
  }
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    type: row.type,
    token_prefix: row.token_prefix,
    is_active: Boolean(row.is_active),
    allowed_ips: Array.isArray(allowed) ? allowed : [],
    last_used_at: row.last_used_at instanceof Date ? row.last_used_at.toISOString() : row.last_used_at,
    created_at: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at,
  };
}

export async function POST(request, { params }) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!db) return NextResponse.json({ error: "Service unavailable" }, { status: 503 });
  const { id } = await params;

  const token = `pf_${randomBytes(24).toString("hex")}`;
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const tokenPrefix = token.slice(0, 12);

  await db.execute(
    "UPDATE api_clients SET token_hash = ?, token_prefix = ?, updated_at = NOW() WHERE id = ?",
    [tokenHash, tokenPrefix, Number(id)],
  );

  const [rows] = await db.execute("SELECT * FROM api_clients WHERE id = ? LIMIT 1", [Number(id)]);
  const row = rowsOf(rows)[0];
  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });

  return NextResponse.json({
    client: serialize(row),
    token,
    note: "Previous token is now invalid. Store this one now.",
  });
}