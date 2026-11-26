import { NextResponse } from "next/server";
import { createDbPool } from "@/lib/server/db";
import { rowsOf } from "@/lib/server/sql-utils";

export const dynamic = "force-dynamic";

const db = process.env.DATABASE_URL ? createDbPool(process.env.DATABASE_URL) : null;
const token = process.env.GITHUB_TOKEN;

async function findRepo(owner, repo) {
  if (!db) return null;
  const [result] = await db.execute(
    "SELECT * FROM github_repositories WHERE owner = ? AND name = ? AND status = 'published' AND visibility = 'public' LIMIT 1",
    [owner, repo],
  );
  return rowsOf(result)[0] || null;
}

export async function GET(request, { params }) {
  if (!db) return NextResponse.json({ message: "Repository not found." }, { status: 404 });
  const { owner, repo } = await params;
  const repository = await findRepo(owner, repo);
  if (!repository) return NextResponse.json({ message: "Repository not found." }, { status: 404 });

  const path = (new URL(request.url).searchParams.get("path") || "").trim().replace(/^\/+|\/+$/g, "");
  const branch = repository.default_branch || "main";
  const fullName = repository.full_name || `${owner}/${repo}`;

  const apiUrl = `https://api.github.com/repos/${fullName}/contents/${path ? encodeURIComponent(path).replace(/%2F/g, "/") : ""}?ref=${encodeURIComponent(branch)}`;
  const headers = { Accept: "application/vnd.github+json", "User-Agent": "portfolio" };
  if (token) headers.Authorization = `Bearer ${token}`;

  const response = await fetch(apiUrl, { headers });
  if (!response.ok) {
    return NextResponse.json({ message: "Could not load directory." }, { status: response.status || 422 });
  }
  const contents = await response.json();
  if (!Array.isArray(contents)) {
    return NextResponse.json({ message: "The requested path is not a directory." }, { status: 422 });
  }

  const entries = contents
    .map((entry) => ({
      name: entry.name,
      path: entry.path,
      type: entry.type === "dir" ? "dir" : "file",
      size: entry.size ?? 0,
      sha: entry.sha ?? null,
    }))
    .sort((a, b) => {
      if (a.type !== b.type) return a.type === "dir" ? -1 : 1;
      return a.name.localeCompare(b.name);
    });

  return NextResponse.json({ path, entries });
}