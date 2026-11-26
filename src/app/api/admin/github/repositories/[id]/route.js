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
  let languages = [];
  let topics = [];
  try { languages = row.languages ? (typeof row.languages === "string" ? JSON.parse(row.languages) : row.languages) : []; } catch {}
  try { topics = row.topics ? (typeof row.topics === "string" ? JSON.parse(row.topics) : row.topics) : []; } catch {}
  return {
    id: row.id,
    github_id: row.github_id,
    name: row.name,
    full_name: row.full_name,
    owner: row.owner,
    description: row.description,
    html_url: row.html_url,
    default_branch: row.default_branch,
    visibility: row.visibility,
    language: row.language,
    languages,
    topics,
    stars: row.stars,
    forks: row.forks,
    open_issues: row.open_issues,
    size_kb: row.size_kb,
    is_fork: Boolean(row.is_fork),
    is_archived: Boolean(row.is_archived),
    status: row.status,
    is_featured: Boolean(row.is_featured),
    display_order: row.display_order,
    readme: row.readme ?? null,
    readme_excerpt: row.readme ? String(row.readme).replace(/<[^>]*>/g, "").slice(0, 240) : null,
    github_created_at: row.github_created_at instanceof Date ? row.github_created_at.toISOString() : row.github_created_at,
    github_updated_at: row.github_updated_at instanceof Date ? row.github_updated_at.toISOString() : row.github_updated_at,
    github_pushed_at: row.github_pushed_at instanceof Date ? row.github_pushed_at.toISOString() : row.github_pushed_at,
    synced_at: row.synced_at instanceof Date ? row.synced_at.toISOString() : row.synced_at,
    last_sync_error: row.last_sync_error,
    sync_source: row.sync_source,
  };
}

export async function GET(request, { params }) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!db) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { id } = await params;
  const [rows] = await db.execute("SELECT * FROM github_repositories WHERE id = ? LIMIT 1", [Number(id)]);
  const row = rowsOf(rows)[0];
  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const [logs] = await db.execute("SELECT * FROM github_sync_logs WHERE github_repository_id = ? ORDER BY created_at DESC LIMIT 10", [Number(id)]);
  return NextResponse.json({ repository: serialize(row), sync_logs: rowsOf(logs) });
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
  if (body.status !== undefined && ["pending", "published", "rejected", "hidden"].includes(body.status)) {
    fields.push("status = ?");
    values.push(body.status);
  }
  if (body.is_featured !== undefined) {
    fields.push("is_featured = ?");
    values.push(Boolean(body.is_featured));
  }
  if (body.display_order !== undefined) {
    fields.push("display_order = ?");
    values.push(Number(body.display_order));
  }
  if (body.description !== undefined) {
    fields.push("description = ?");
    values.push(body.description === null ? null : String(body.description));
  }
  if (body.topics !== undefined && Array.isArray(body.topics)) {
    fields.push("topics = ?");
    values.push(JSON.stringify(body.topics));
  }
  if (fields.length) {
    await db.execute(`UPDATE github_repositories SET ${fields.join(", ")}, updated_at = NOW() WHERE id = ?`, [...values, Number(id)]);
  }

  const [rows] = await db.execute("SELECT * FROM github_repositories WHERE id = ? LIMIT 1", [Number(id)]);
  const row = rowsOf(rows)[0];
  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ repository: serialize(row) });
}

export async function DELETE(request, { params }) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!db) return NextResponse.json({ error: "Service unavailable" }, { status: 503 });
  const { id } = await params;
  await db.execute("DELETE FROM github_repositories WHERE id = ?", [Number(id)]);
  return NextResponse.json({ success: true });
}