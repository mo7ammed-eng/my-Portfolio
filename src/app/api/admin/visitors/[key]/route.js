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

export async function GET(request, { params }) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!db) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { key } = await params;

  const [sessionResult] = await db.execute("SELECT * FROM visitor_sessions WHERE session_key = ? LIMIT 1", [key]);
  const sessionRow = rowsOf(sessionResult)[0];
  if (!sessionRow) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const sessionId = sessionRow.id;

  const [activitiesResult] = await db.execute(
    "SELECT * FROM request_activities WHERE visitor_session_id = ? ORDER BY created_at DESC LIMIT 50",
    [sessionId],
  );
  const activities = rowsOf(activitiesResult).map((r) => ({
    id: r.id,
    source: r.source,
    method: r.method,
    path: r.path ? `/${r.path}` : null,
    status: r.status,
    duration_ms: r.duration_ms,
    ip: r.ip,
    created_at: r.created_at instanceof Date ? r.created_at.toISOString() : r.created_at,
  }));

  const [pagesResult] = await db.execute(
    "SELECT path, COUNT(*) AS count FROM request_activities WHERE visitor_session_id = ? AND path IS NOT NULL GROUP BY path ORDER BY count DESC",
    [sessionId],
  );
  const pages = rowsOf(pagesResult).map((r) => ({ path: `/${r.path}`, count: Number(r.count || 0) }));

  const stats = {
    total_requests: activities.length,
    pages_viewed: pages.length,
  };

  return NextResponse.json({
    session: {
      session_key: sessionRow.session_key,
      ip: sessionRow.ip,
      country: sessionRow.country,
      city: sessionRow.city,
      browser: sessionRow.browser,
      browser_version: sessionRow.browser_version,
      os: sessionRow.os,
      device_type: sessionRow.device_type,
      is_bot: Boolean(sessionRow.is_bot),
      requests_count: sessionRow.requests_count,
      pages_count: sessionRow.pages_count,
      first_seen_at: sessionRow.first_seen_at instanceof Date ? sessionRow.first_seen_at.toISOString() : sessionRow.first_seen_at,
      last_activity_at: sessionRow.last_activity_at instanceof Date ? sessionRow.last_activity_at.toISOString() : sessionRow.last_activity_at,
      user_agent: sessionRow.user_agent,
    },
    stats,
    pages,
    activities,
  });
}