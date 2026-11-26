import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { createAdminGuard } from "@/lib/server/admin-guard";
import { createDbPool } from "@/lib/server/db";
import { rowsOf } from "@/lib/server/sql-utils";
import { readJson } from "@/lib/server/request-utils";
import { createHash, randomBytes } from "node:crypto";

export const dynamic = "force-dynamic";

const db = process.env.DATABASE_URL ? createDbPool(process.env.DATABASE_URL) : null;
const isAdmin = createAdminGuard({
  jwtSecret: process.env.JWT_SECRET || "",
  getToken: async () => (await cookies()).get("admin_token")?.value,
});

const TYPES = ["website", "whatsapp_bot", "telegram_bot", "mobile_app", "external_api"];

function serialize(row, activitiesCount = 0) {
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
    activities_count: activitiesCount,
  };
}

function slugify(name) {
  return String(name).toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "client";
}

async function uniqueSlug(base) {
  let slug = base;
  let i = 1;
  while (true) {
    const [result] = await db.execute("SELECT id FROM api_clients WHERE slug = ? LIMIT 1", [slug]);
    if (!rowsOf(result).length) return slug;
    slug = `${base}-${i++}`;
  }
}

function makeToken() {
  return `pf_${randomBytes(24).toString("hex")}`; // 48 chars
}

export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!db) return NextResponse.json({ data: [] });
  const [result] = await db.execute(
    "SELECT ac.*, (SELECT COUNT(*) FROM request_activities ra WHERE ra.api_client_id = ac.id) AS activities_count FROM api_clients ac ORDER BY ac.name ASC",
  );
  const data = rowsOf(result).map((row) => serialize(row, Number(row.activities_count || 0)));
  return NextResponse.json({ data });
}

export async function POST(request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!db) return NextResponse.json({ error: "Service unavailable" }, { status: 503 });

  const parsed = await readJson(request);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data && typeof parsed.data === "object" && !Array.isArray(parsed.data) ? parsed.data : {};
  const name = String(body.name ?? "").trim();
  const type = String(body.type ?? "").trim();
  const allowedIps = Array.isArray(body.allowed_ips) ? body.allowed_ips : null;

  if (!name || !TYPES.includes(type)) {
    return NextResponse.json({ error: "Validation failed" }, { status: 422 });
  }

  const token = makeToken();
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const tokenPrefix = token.slice(0, 12);
  const slug = await uniqueSlug(slugify(name));

  const [insertResult] = await db.execute(
    "INSERT INTO api_clients (name, slug, type, token_hash, token_prefix, is_active, allowed_ips, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, TRUE, ?, NULL, NOW(), NOW())",
    [name, slug, type, tokenHash, tokenPrefix, allowedIps ? JSON.stringify(allowedIps) : null],
  );
  const id = insertResult.insertId;

  const [rows] = await db.execute("SELECT * FROM api_clients WHERE id = ? LIMIT 1", [id]);
  const row = rowsOf(rows)[0];
  return NextResponse.json(
    {
      client: serialize(row, 0),
      token,
      note: "Store this token now. It cannot be retrieved again.",
    },
    { status: 201 },
  );
}