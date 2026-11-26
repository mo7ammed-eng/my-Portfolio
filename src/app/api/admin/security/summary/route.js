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
    return NextResponse.json({
      totals: { blocked_ips: 0, blocked_users: 0, events_7d: 0, critical_events_7d: 0, failed_requests_24h: 0 },
      by_type: [],
      recent_events: [],
    });
  }

  const [blockedIps] = await db.execute("SELECT COUNT(*) AS c FROM blocked_ips WHERE is_active = TRUE");
  const [blockedUsers] = await db.execute("SELECT COUNT(*) AS c FROM blocked_users WHERE is_active = TRUE");
  const [events7d] = await db.execute("SELECT COUNT(*) AS c FROM security_events WHERE created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)");
  const [critical7d] = await db.execute("SELECT COUNT(*) AS c FROM security_events WHERE created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY) AND severity IN ('high','critical')");
  const [failed24h] = await db.execute("SELECT COUNT(*) AS c FROM request_activities WHERE created_at >= DATE_SUB(NOW(), INTERVAL 1 DAY) AND status IN (401,403,429)");

  const [byTypeResult] = await db.execute(
    "SELECT type, COUNT(*) AS count FROM security_events WHERE created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY) GROUP BY type ORDER BY count DESC LIMIT 8",
  );
  const byType = rowsOf(byTypeResult).map((r) => ({ type: r.type, count: Number(r.count || 0) }));

  const [recentResult] = await db.execute(
    "SELECT se.*, u.name AS user_name, a.name AS admin_name FROM security_events se LEFT JOIN users u ON u.id = se.user_id LEFT JOIN users a ON a.id = se.admin_id ORDER BY se.created_at DESC LIMIT 10",
  );
  const recentEvents = rowsOf(recentResult).map((r) => ({
    id: r.id,
    type: r.type,
    severity: r.severity,
    description: r.description,
    ip: r.ip,
    user_id: r.user_id,
    admin_id: r.admin_id,
    metadata: r.metadata ? (typeof r.metadata === "string" ? JSON.parse(r.metadata) : r.metadata) : null,
    created_at: r.created_at instanceof Date ? r.created_at.toISOString() : r.created_at,
  }));

  return NextResponse.json({
    totals: {
      blocked_ips: Number(rowsOf(blockedIps)[0]?.c || 0),
      blocked_users: Number(rowsOf(blockedUsers)[0]?.c || 0),
      events_7d: Number(rowsOf(events7d)[0]?.c || 0),
      critical_events_7d: Number(rowsOf(critical7d)[0]?.c || 0),
      failed_requests_24h: Number(rowsOf(failed24h)[0]?.c || 0),
    },
    by_type: byType,
    recent_events: recentEvents,
  });
}