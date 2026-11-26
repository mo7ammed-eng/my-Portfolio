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

async function getToken() {
  if (!db) return process.env.GITHUB_TOKEN || null;
  const [result] = await db.execute("SELECT access_token FROM github_accounts WHERE is_active = TRUE ORDER BY connected_at DESC LIMIT 1");
  const row = rowsOf(result)[0];
  return (row?.access_token) || process.env.GITHUB_TOKEN || null;
}

async function syncAll(token) {
  const synced = { synced: 0, created: 0, failed: 0 };
  if (!db || !token) return synced;
  const res = await fetch("https://api.github.com/user/repos?per_page=100&sort=updated", {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "User-Agent": "portfolio" },
  });
  if (!res.ok) throw new Error("Could not sync repositories.");
  const repos = await res.json();
  for (const repo of repos) {
    try {
      const [existing] = await db.execute("SELECT id FROM github_repositories WHERE github_id = ? LIMIT 1", [repo.id]);
      if (rowsOf(existing).length) {
        await db.execute(
          "UPDATE github_repositories SET name=?, full_name=?, owner=?, description=?, html_url=?, default_branch=?, visibility=?, language=?, topics=?, stars=?, forks=?, open_issues=?, size_kb=?, is_fork=?, is_archived=?, github_updated_at=?, github_pushed_at=?, synced_at=? WHERE github_id=?",
          [repo.name, repo.full_name, repo.owner?.login || "", repo.description ?? null, repo.html_url, repo.default_branch || "main", repo.private ? "private" : "public", repo.language ?? null, JSON.stringify(repo.topics || []), repo.stargazers_count ?? 0, repo.forks_count ?? 0, repo.open_issues_count ?? 0, repo.size ?? 0, Boolean(repo.fork), Boolean(repo.archived), repo.updated_at ?? null, repo.pushed_at ?? null, new Date(), repo.id],
        );
        synced.synced++;
      } else {
        await db.execute(
          "INSERT INTO github_repositories (github_id, name, full_name, owner, description, html_url, default_branch, visibility, language, languages, topics, stars, forks, open_issues, size_kb, is_fork, is_archived, status, is_featured, display_order, github_created_at, github_updated_at, github_pushed_at, synced_at, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
          [repo.id, repo.name, repo.full_name, repo.owner?.login || "", repo.description ?? null, repo.html_url, repo.default_branch || "main", repo.private ? "private" : "public", repo.language ?? null, JSON.stringify({}), JSON.stringify(repo.topics || []), repo.stargazers_count ?? 0, repo.forks_count ?? 0, repo.open_issues_count ?? 0, repo.size ?? 0, Boolean(repo.fork), Boolean(repo.archived), "pending", false, 0, repo.created_at ?? null, repo.updated_at ?? null, repo.pushed_at ?? null, new Date(), new Date(), new Date()],
        );
        synced.created++;
      }
    } catch {
      synced.failed++;
    }
  }
  if (db) {
    await db.execute("UPDATE github_accounts SET last_synced_at = NOW() WHERE is_active = TRUE");
  }
  return synced;
}

export async function POST() {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const token = await getToken();
  if (!token) return NextResponse.json({ message: "GitHub is not configured." }, { status: 503 });
  try {
    const result = await syncAll(token);
    return NextResponse.json({ success: true, sync: result });
  } catch (e) {
    return NextResponse.json({ message: e instanceof Error ? e.message : "Sync failed" }, { status: 422 });
  }
}