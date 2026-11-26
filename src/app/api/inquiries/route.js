import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { createAdminGuard } from "@/lib/server/admin-guard";
import { createDbPool } from "@/lib/server/db";
import { insertRecord, headerOf, rowsOf } from "@/lib/server/sql-utils";
import { readJson } from "@/lib/server/request-utils";

export const dynamic = "force-dynamic";

const db = process.env.DATABASE_URL ? createDbPool(process.env.DATABASE_URL) : null;
const isAdmin = createAdminGuard({
  jwtSecret: process.env.JWT_SECRET || "",
  getToken: async () => (await cookies()).get("admin_token")?.value,
});

function serialize(row) {
  return {
    id: String(row.id),
    name: row.name,
    email: row.email,
    message: row.message,
    ip: row.ip,
    read: Boolean(row.read),
    created_at: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at,
  };
}

export async function GET(request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!db) return NextResponse.json([], { status: 503 });
  const unread = new URL(request.url).searchParams.get("unread") === "true";
  const sql = unread
    ? "SELECT * FROM contact_messages WHERE `read` = FALSE ORDER BY created_at DESC"
    : "SELECT * FROM contact_messages ORDER BY created_at DESC";
  const [result] = await db.execute(sql);
  return NextResponse.json(rowsOf(result).map(serialize));
}

export async function POST(request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!db) return NextResponse.json({ error: "Service unavailable" }, { status: 503 });
  const parsed = await readJson(request);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data && typeof parsed.data === "object" && !Array.isArray(parsed.data) ? parsed.data : {};
  const name = String(body.name ?? "").trim();
  const email = String(body.email ?? "").trim();
  const message = String(body.message ?? "").trim();
  if (!name || !email || !message) {
    return NextResponse.json({ error: "Validation failed" }, { status: 422 });
  }
  const [result] = await insertRecord((sql, values) => db.execute(sql, values), "contact_messages", {
    name,
    email,
    message,
    ip: "",
    read: false,
  });
  const id = Number(headerOf(result)?.insertId ?? 0);
  const [rows] = await db.execute("SELECT * FROM contact_messages WHERE id = ? LIMIT 1", [id]);
  const row = rowsOf(rows)[0];
  return NextResponse.json(row ? serialize(row) : { id: String(id) }, { status: 201 });
}