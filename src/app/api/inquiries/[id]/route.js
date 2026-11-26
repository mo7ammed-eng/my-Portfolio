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
    id: String(row.id),
    name: row.name,
    email: row.email,
    message: row.message,
    ip: row.ip,
    read: Boolean(row.read),
    created_at: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at,
  };
}

export async function GET(request, { params }) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!db) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { id } = await params;
  const [result] = await db.execute("SELECT * FROM contact_messages WHERE id = ? LIMIT 1", [Number(id)]);
  const row = rowsOf(result)[0];
  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(serialize(row));
}

export async function PATCH(request, { params }) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!db) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { id } = await params;
  const parsed = await readJson(request);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data && typeof parsed.data === "object" && !Array.isArray(parsed.data) ? parsed.data : {};
  const fields = [];
  const values = [];
  if (body.read !== undefined) {
    fields.push("`read` = ?");
    values.push(Boolean(body.read));
  }
  if (body.name !== undefined) {
    fields.push("name = ?");
    values.push(String(body.name));
  }
  if (body.email !== undefined) {
    fields.push("email = ?");
    values.push(String(body.email));
  }
  if (body.message !== undefined) {
    fields.push("message = ?");
    values.push(String(body.message));
  }
  if (fields.length) {
    await db.execute(`UPDATE contact_messages SET ${fields.join(", ")} WHERE id = ?`, [...values, Number(id)]);
  }
  const [result] = await db.execute("SELECT * FROM contact_messages WHERE id = ? LIMIT 1", [Number(id)]);
  const row = rowsOf(result)[0];
  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(serialize(row));
}

export async function DELETE(request, { params }) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!db) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { id } = await params;
  await db.execute("DELETE FROM contact_messages WHERE id = ?", [Number(id)]);
  return NextResponse.json({ success: true });
}