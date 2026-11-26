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
    readme_excerpt: row.readme ? String(row.readme).replace(/<[^>]*>/g, "").slice(0, 240) : null,
    github_created_at: row.github_created_at instanceof Date ? row.github_created_at.toISOString() : row.github_created_at,
    github_updated_at: row.github_updated_at instanceof Date ? row.github_updated_at.toISOString() : row.github_updated_at,
    github_pushed_at: row.github_pushed_at instanceof Date ? row.github_pushed_at.toISOString() : row.github_pushed_at,
    synced_at: row.synced_at instanceof Date ? row.synced_at.toISOString() : row.synced_at,
    last_sync_error: row.last_sync_error,
    sync_source: row.sync_source,
  };
}

export async function GET(request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!db) return NextResponse.json({ data: [] });

  const url = new URL(request.url);
  const status = url.searchParams.get("status");
  const visibility = url.searchParams.get("visibility");
  const q = (url.searchParams.get("q") || "").trim();
  const sort = url.searchParams.get("sort") || "display";
  const perPage = Math.min(100, Math.max(1, Number(url.searchParams.get("per_page") || 20)));
  const page = Math.max(1, Number(url.searchParams.get("page") || 1));

  const conditions = [];
  const values = [];
  if (status && ["pending", "published", "rejected", "hidden"].includes(status)) {
    conditions.push("status = ?");
    values.push(status);
  }
  if (visibility) {
    conditions.push("visibility = ?");
    values.push(visibility);
  }
  if (q) {
    conditions.push("(name LIKE ? OR full_name LIKE ? OR description LIKE ? OR language LIKE ?)");
    values.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`);
  }
  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";

  const order =
    sort === "updated" ? "ORDER BY github_pushed_at DESC" :
    sort === "stars" ? "ORDER BY stars DESC" :
    sort === "name" ? "ORDER BY name ASC" :
    "ORDER BY display_order ASC, is_featured DESC, github_pushed_at DESC";

  const [countResult] = await db.execute(`SELECT COUNT(*) AS total FROM github_repositories ${where}`, values);
  const total = Number(rowsOf(countResult)[0]?.total || 0);

  const offset = (page - 1) * perPage;
  const [result] = await db.execute(
    `SELECT * FROM github_repositories ${where} ${order} LIMIT ? OFFSET ?`,
    [...values, perPage, offset],
  );

  return NextResponse.json({
    data: rowsOf(result).map(serialize),
    meta: { total, page, per_page: perPage, last_page: Math.max(1, Math.ceil(total / perPage)) },
  });
}
