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

function redirectTo(request, params) {
  const url = new URL("/admin/github", request.url);
  for (const [key, value] of Object.entries(params)) {
    if (value) url.searchParams.set(key, value);
  }
  return NextResponse.redirect(url);
}

async function exchangeCode(code, redirectUri) {
  const res = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GITHUB_CLIENT_ID || "",
      client_secret: process.env.GITHUB_CLIENT_SECRET || "",
      code,
      redirect_uri: redirectUri,
    }),
  });
  if (!res.ok) throw new Error("GitHub rejected the OAuth code.");
  const data = await res.json();
  if (!data.access_token) throw new Error(data.error_description || "GitHub did not return an access token.");
  return data;
}

async function githubUser(token) {
  const res = await fetch("https://api.github.com/user", {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "User-Agent": "portfolio" },
  });
  if (!res.ok) throw new Error("Could not load GitHub user.");
  return res.json();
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
      const values = [
        repo.id,
        repo.name,
        repo.full_name,
        repo.owner?.login || "",
        repo.description ?? null,
        repo.html_url,
        repo.default_branch || "main",
        repo.private ? "private" : "public",
        repo.language ?? null,
        JSON.stringify(repo.languages_url ? {} : {}),
        JSON.stringify(repo.topics || []),
        repo.stargazers_count ?? 0,
        repo.forks_count ?? 0,
        repo.open_issues_count ?? 0,
        repo.size ?? 0,
        Boolean(repo.fork),
        Boolean(repo.archived),
        "pending",
        false,
        0,
        repo.created_at ?? null,
        repo.updated_at ?? null,
        repo.pushed_at ?? null,
        new Date(),
      ];
      if (rowsOf(existing).length) {
        await db.execute(
          "UPDATE github_repositories SET name=?, full_name=?, owner=?, description=?, html_url=?, default_branch=?, visibility=?, language=?, topics=?, stars=?, forks=?, open_issues=?, size_kb=?, is_fork=?, is_archived=?, github_updated_at=?, github_pushed_at=?, synced_at=? WHERE github_id=?",
          [repo.name, repo.full_name, repo.owner?.login || "", repo.description ?? null, repo.html_url, repo.default_branch || "main", repo.private ? "private" : "public", repo.language ?? null, JSON.stringify(repo.topics || []), repo.stargazers_count ?? 0, repo.forks_count ?? 0, repo.open_issues_count ?? 0, repo.size ?? 0, Boolean(repo.fork), Boolean(repo.archived), repo.updated_at ?? null, repo.pushed_at ?? null, new Date(), repo.id],
        );
        synced.synced++;
      } else {
        await db.execute(
          "INSERT INTO github_repositories (github_id, name, full_name, owner, description, html_url, default_branch, visibility, language, languages, topics, stars, forks, open_issues, size_kb, is_fork, is_archived, status, is_featured, display_order, github_created_at, github_updated_at, github_pushed_at, synced_at, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
          [...values, new Date(), new Date()],
        );
        synced.created++;
      }
    } catch {
      synced.failed++;
    }
  }
  return synced;
}

export async function GET(request) {
  if (!(await isAdmin())) return NextResponse.redirect(new URL("/admin/login", request.url));

  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code");
  const state = searchParams.get("state");
  const oauthError = searchParams.get("error_description") || searchParams.get("error");

  const store = await cookies();
  const expectedState = store.get("github_oauth_state")?.value;

  const clearState = (res) => {
    res.cookies.set("github_oauth_state", "", { maxAge: 0, path: "/" });
    return res;
  };

  if (oauthError) return clearState(redirectTo(request, { error: oauthError }));

  if (!code || !state || !expectedState || state !== expectedState) {
    return clearState(redirectTo(request, { error: "Invalid or expired OAuth state. Try connecting again." }));
  }

  const redirectUri = process.env.GITHUB_REDIRECT_URI || new URL("/api/admin/github/callback", request.url).toString();

  let syncResult = null;
  let syncError = null;
  let username = "";
  try {
    const tokenData = await exchangeCode(code, redirectUri);
    const user = await githubUser(tokenData.access_token);
    username = user.login || "";
    if (db) {
      await db.execute(
        "INSERT INTO github_accounts (github_user_id, username, avatar_url, access_token, scopes, is_active, connected_at, created_at, updated_at) VALUES (?,?,?,?,?,TRUE,NOW(),NOW(),NOW()) ON DUPLICATE KEY UPDATE username=VALUES(username), avatar_url=VALUES(avatar_url), access_token=VALUES(access_token), scopes=VALUES(scopes), is_active=TRUE, connected_at=NOW(), updated_at=NOW()",
        [String(user.id), user.login, user.avatar_url ?? null, tokenData.access_token, JSON.stringify((tokenData.scope || "").split(",").map((s) => s.trim()).filter(Boolean))],
      );
    }
    try {
      syncResult = await syncAll(tokenData.access_token);
    } catch (e) {
      syncError = e instanceof Error ? e.message : "Sync failed";
    }
  } catch (e) {
    return clearState(redirectTo(request, { error: e instanceof Error ? e.message : "GitHub account could not be connected." }));
  }

  return clearState(
    redirectTo(request, {
      connected: "1",
      username,
      synced: String(syncResult?.synced ?? 0),
      sync_error: syncError || "",
    }),
  );
}