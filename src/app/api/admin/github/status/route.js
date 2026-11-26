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

export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!db) {
    return NextResponse.json({ configured: false, has_token: false, account: null, counts: { all: 0, pending: 0, published: 0, rejected: 0, hidden: 0 } });
  }

  const configured = Boolean(process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET);
  const [accountResult] = await db.execute(
    "SELECT * FROM github_accounts WHERE is_active = TRUE ORDER BY connected_at DESC LIMIT 1",
  );
  const accountRow = rowsOf(accountResult)[0];

  const [countsResult] = await db.execute(
    "SELECT status, COUNT(*) AS c FROM github_repositories GROUP BY status",
  );
  const counts = { all: 0, pending: 0, published: 0, rejected: 0, hidden: 0 };
  for (const r of rowsOf(countsResult)) {
    counts.all += Number(r.c || 0);
    if (r.status in counts) counts[r.status] = Number(r.c || 0);
  }

  const hasToken = Boolean(accountRow?.access_token || process.env.GITHUB_TOKEN);

  return NextResponse.json({
    configured,
    has_token: hasToken,
    account: accountRow
      ? {
          username: accountRow.username,
          avatar_url: accountRow.avatar_url,
          connected_at: accountRow.connected_at instanceof Date ? accountRow.connected_at.toISOString() : accountRow.connected_at,
          last_synced_at: accountRow.last_synced_at instanceof Date ? accountRow.last_synced_at.toISOString() : accountRow.last_synced_at,
          scopes: accountRow.scopes ? (typeof accountRow.scopes === "string" ? JSON.parse(accountRow.scopes) : accountRow.scopes) : [],
        }
      : null,
    counts,
  });
}