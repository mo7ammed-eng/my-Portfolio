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
  if (!db) return NextResponse.json({ window_days: 30, clients: [], unattributed: [] });

  const [clientsResult] = await db.execute(
    "SELECT id, name, type, (SELECT COUNT(*) FROM request_activities ra WHERE ra.api_client_id = ac.id AND ra.created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)) AS activities_count FROM api_clients ac ORDER BY activities_count DESC",
  );
  const clients = rowsOf(clientsResult).map((row) => ({
    id: row.id,
    name: row.name,
    type: row.type,
    activities_count: Number(row.activities_count || 0),
  }));

  const [unattributedResult] = await db.execute(
    "SELECT source, COUNT(*) AS count FROM request_activities WHERE api_client_id IS NULL AND created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY) GROUP BY source",
  );
  const unattributed = rowsOf(unattributedResult).map((row) => ({
    source: row.source,
    count: Number(row.count || 0),
  }));

  return NextResponse.json({ window_days: 30, clients, unattributed });
}