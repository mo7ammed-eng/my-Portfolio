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
  if (!db) return NextResponse.json({ by_level: {}, by_category: [] });

  const days = Number(new URL(request.url).searchParams.get("days") || 7);

  const [levelResult] = await db.execute(
    "SELECT level, COUNT(*) AS count FROM system_logs WHERE created_at >= DATE_SUB(NOW(), INTERVAL ? DAY) GROUP BY level",
    [days],
  );
  const byLevel = {};
  for (const row of rowsOf(levelResult)) byLevel[row.level] = Number(row.count || 0);

  const [catResult] = await db.execute(
    "SELECT category, COUNT(*) AS count FROM system_logs WHERE created_at >= DATE_SUB(NOW(), INTERVAL ? DAY) GROUP BY category",
    [days],
  );
  const byCategory = rowsOf(catResult).map((r) => ({ category: r.category, count: Number(r.count || 0) }));

  return NextResponse.json({ by_level: byLevel, by_category: byCategory });
}