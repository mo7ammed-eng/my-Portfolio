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

const TYPES = ["website", "whatsapp_bot", "telegram_bot", "mobile_app", "external_api"];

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

export async function PATCH(request, { params }) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!db) return NextResponse.json({ error: "Service unavailable" }, { status: 503 });
  const { id } = await params;

  const parsed = await readJson(request);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data && typeof parsed.data === "object" && !Array.isArray(parsed.data) ? parsed.data : {};

  const fields = [];
  const values = [];
  if (body.name !== undefined) {
    fields.push("name = ?");
    values.push(String(body.name));
  }
  if (body.type !== undefined && TYPES.includes(body.type)) {
    fields.push("type = ?");
    values.push(String(body.type));
  }
  if (body.is_active !== undefined) {
    fields.push("is_active = ?");
    values.push(Boolean(body.is_active));
  }
  if (body.allowed_ips !== undefined) {
    fields.push("allowed_ips = ?");
    values.push(body.allowed_ips === null ? null : JSON.stringify(body.allowed_ips));
  }
  if (fields.length) {
    await db.execute(`UPDATE api_clients SET ${fields.join(", ")}, updated_at = NOW() WHERE id = ?`, [...values, Number(id)]);
  }

  const [rows] = await db.execute("SELECT * FROM api_clients WHERE id = ? LIMIT 1", [Number(id)]);
  const row = rowsOf(rows)[0];
  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ client: serialize(row) });
}

export async function DELETE(request, { params }) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!db) return NextResponse.json({ error: "Service unavailable" }, { status: 503 });
  const { id } = await params;
  await db.execute("DELETE FROM api_clients WHERE id = ?", [Number(id)]);
  return NextResponse.json({ success: true });
}