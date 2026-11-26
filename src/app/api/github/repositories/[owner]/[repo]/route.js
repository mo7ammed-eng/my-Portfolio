import { NextResponse } from "next/server";
import { createDbPool } from "@/lib/server/db";
import { rowsOf } from "@/lib/server/sql-utils";

export const dynamic = "force-dynamic";

const db = process.env.DATABASE_URL ? createDbPool(process.env.DATABASE_URL) : null;

function serialize(row, withReadme) {
  let languages = [];
  let topics = [];
  try { languages = row.languages ? (typeof row.languages === "string" ? JSON.parse(row.languages) : row.languages) : []; } catch {}
  try { topics = row.topics ? (typeof row.topics === "string" ? JSON.parse(row.topics) : row.topics) : []; } catch {}
  const base = {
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
  if (withReadme) base.readme = row.readme ?? null;
  return base;
}

export async function GET(request, { params }) {
  if (!db) return NextResponse.json({ message: "Repository not found." }, { status: 404 });
  const { owner, repo } = await params;

  const [result] = await db.execute(
    "SELECT * FROM github_repositories WHERE owner = ? AND name = ? AND status = 'published' AND visibility = 'public' LIMIT 1",
    [owner, repo],
  );
  const row = rowsOf(result)[0];
  if (!row) return NextResponse.json({ message: "Repository not found." }, { status: 404 });

  return NextResponse.json({ repository: serialize(row, true) });
}