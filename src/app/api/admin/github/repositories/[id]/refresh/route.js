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

export async function POST(request, { params }) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!db) return NextResponse.json({ error: "Service unavailable" }, { status: 503 });
  const { id } = await params;

  const [rows] = await db.execute("SELECT * FROM github_repositories WHERE id = ? LIMIT 1", [Number(id)]);
  const row = rowsOf(rows)[0];
  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const token = process.env.GITHUB_TOKEN || null;
  const headers = { Accept: "application/vnd.github+json", "User-Agent": "portfolio" };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`https://api.github.com/repos/${row.full_name}`, { headers });
  if (!res.ok) return NextResponse.json({ message: "Refresh failed." }, { status: res.status || 422 });
  const repo = await res.json();

  await db.execute(
    "UPDATE github_repositories SET name=?, description=?, html_url=?, default_branch=?, visibility=?, language=?, topics=?, stars=?, forks=?, open_issues=?, size_kb=?, is_fork=?, is_archived=?, github_updated_at=?, github_pushed_at=?, synced_at=? WHERE id=?",
    [repo.name, repo.description ?? null, repo.html_url, repo.default_branch || "main", repo.private ? "private" : "public", repo.language ?? null, JSON.stringify(repo.topics || []), repo.stargazers_count ?? 0, repo.forks_count ?? 0, repo.open_issues_count ?? 0, repo.size ?? 0, Boolean(repo.fork), Boolean(repo.archived), repo.updated_at ?? null, repo.pushed_at ?? null, new Date(), Number(id)],
  );

  const [updated] = await db.execute("SELECT * FROM github_repositories WHERE id = ? LIMIT 1", [Number(id)]);
  const updatedRow = rowsOf(updated)[0];
  return NextResponse.json({ repository: serialize(updatedRow) });
}