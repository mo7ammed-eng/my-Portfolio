import { NextResponse } from "next/server";
import { createDbPool } from "@/lib/server/db";
import { rowsOf } from "@/lib/server/sql-utils";

export const dynamic = "force-dynamic";

const db = process.env.DATABASE_URL ? createDbPool(process.env.DATABASE_URL) : null;
const token = process.env.GITHUB_TOKEN;

function detectLanguage(name) {
  const ext = (name.split(".").pop() || "").toLowerCase();
  const map = {
    js: "JavaScript", ts: "TypeScript", tsx: "TypeScript", jsx: "JavaScript",
    py: "Python", php: "PHP", md: "Markdown", json: "JSON", css: "CSS",
    html: "HTML", yml: "YAML", yaml: "YAML", sh: "Shell", go: "Go",
    rs: "Rust", java: "Java", kt: "Kotlin", swift: "Swift", sql: "SQL",
  };
  return map[ext] || null;
}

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
  if (!path) return NextResponse.json({ message: "A file path is required." }, { status: 422 });

  const branch = repository.default_branch || "main";
  const fullName = repository.full_name || `${owner}/${repo}`;
  const apiUrl = `https://api.github.com/repos/${fullName}/contents/${encodeURIComponent(path).replace(/%2F/g, "/")}?ref=${encodeURIComponent(branch)}`;
  const headers = { Accept: "application/vnd.github+json", "User-Agent": "portfolio" };
  if (token) headers.Authorization = `Bearer ${token}`;

  const response = await fetch(apiUrl, { headers });
  if (!response.ok) {
    return NextResponse.json({ message: "Could not load file." }, { status: response.status || 422 });
  }
  const file = await response.json();
  if (Array.isArray(file)) {
    return NextResponse.json({ message: "The requested path is not a file." }, { status: 422 });
  }

  const size = Number(file.size || 0);
  const limit = 524288;
  if (size > limit) {
    return NextResponse.json({
      path: file.path,
      name: file.name,
      size,
      language: detectLanguage(file.name),
      binary: false,
      too_large: true,
      content: null,
      html_url: file.html_url ?? null,
    });
  }

  const encoded = file.content || null;
  const encoding = file.encoding || "base64";
  let content = null;
  let binary = false;
  if (encoded && encoding === "base64") {
    try {
      const buf = Buffer.from(encoded.replace(/[\n\r]/g, ""), "base64");
      content = buf.toString("utf8");
      if (buf.includes(0) || !Buffer.isEncoding("utf8")) binary = false;
      // basic binary check
      if (content.includes("\u0000")) binary = true;
    } catch {
      content = null;
      binary = true;
    }
  }

  return NextResponse.json({
    path: file.path,
    name: file.name,
    size,
    language: detectLanguage(file.name),
    binary,
    too_large: false,
    content: binary ? null : content,
    html_url: file.html_url ?? null,
  });
}