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

export async function GET(request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!db) return NextResponse.json({ data: [] });

  const perPage = Math.min(100, Math.max(1, Number(new URL(request.url).searchParams.get("per_page") || 25)));
  const [result] = await db.execute(
    "SELECT gsl.*, gr.full_name AS repository_full_name FROM github_sync_logs gsl LEFT JOIN github_repositories gr ON gr.id = gsl.github_repository_id ORDER BY gsl.created_at DESC LIMIT ?",
    [perPage],
  );
  return NextResponse.json({ data: rowsOf(result) });
}