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

function dayKey(date) {
  return date.toISOString().slice(0, 10);
}

function dailySeries(map, days) {
  const series = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = dayKey(d);
    series.push({
      date: key,
      label: days <= 7 ? d.toLocaleDateString("en-US", { weekday: "short" }) : d.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
      count: map.get(key) ?? 0,
    });
  }
  return series;
}

export async function GET(request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!db) {
    return NextResponse.json({
      range: { days: 7, from: new Date().toISOString(), to: new Date().toISOString() },
      totals: {},
      charts: {},
      recent_activity: [],
      recent_logs: [],
    });
  }

  const range = new URL(request.url).searchParams.get("range") || "7d";
  const days = range === "1d" ? 1 : range === "30d" ? 30 : range === "90d" ? 90 : 7;
  const from = new Date();
  from.setDate(from.getDate() - (days - 1));
  from.setHours(0, 0, 0, 0);

  const [reqSeriesResult] = await db.execute(
    "SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS day, COUNT(*) AS count FROM request_activities WHERE created_at >= ? GROUP BY day",
    [from],
  );
  const reqMap = new Map(rowsOf(reqSeriesResult).map((r) => [String(r.day), Number(r.count || 0)]));

  const [visSeriesResult] = await db.execute(
    "SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS day, COUNT(DISTINCT visitor_session_id) AS count FROM request_activities WHERE created_at >= ? AND visitor_session_id IS NOT NULL GROUP BY day",
    [from],
  );
  const visMap = new Map(rowsOf(visSeriesResult).map((r) => [String(r.day), Number(r.count || 0)]));

  const [errSeriesResult] = await db.execute(
    "SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS day, COUNT(*) AS count FROM system_logs WHERE created_at >= ? AND level IN ('error','critical') GROUP BY day",
    [from],
  );
  const errMap = new Map(rowsOf(errSeriesResult).map((r) => [String(r.day), Number(r.count || 0)]));

  const [sourcesResult] = await db.execute(
    "SELECT source, COUNT(*) AS count FROM request_activities WHERE created_at >= ? GROUP BY source ORDER BY count DESC",
    [from],
  );
  const sources = rowsOf(sourcesResult).map((r) => ({ source: r.source, count: Number(r.count || 0) }));

  const [topPagesResult] = await db.execute(
    "SELECT path, COUNT(*) AS count FROM request_activities WHERE created_at >= ? AND path IS NOT NULL GROUP BY path ORDER BY count DESC LIMIT 8",
    [from],
  );
  const topPages = rowsOf(topPagesResult).map((r) => ({ path: `/${r.path}`, count: Number(r.count || 0) }));

  const [repoStatusResult] = await db.execute("SELECT status, COUNT(*) AS count FROM github_repositories GROUP BY status");
  const repositoryStatuses = rowsOf(repoStatusResult).map((r) => ({ status: r.status, count: Number(r.count || 0) }));

  const [totalsResult] = await db.execute(
    `SELECT
      (SELECT COUNT(*) FROM visitor_sessions) AS visitors,
      (SELECT COUNT(*) FROM visitor_sessions WHERE last_activity_at >= ?) AS visitors_in_range,
      (SELECT COUNT(*) FROM visitor_sessions WHERE last_activity_at >= DATE_SUB(NOW(), INTERVAL 5 MINUTE)) AS active_sessions,
      (SELECT COUNT(*) FROM request_activities WHERE created_at >= ?) AS requests,
      (SELECT COUNT(*) FROM request_activities WHERE DATE(created_at) = CURDATE()) AS requests_today,
      (SELECT COUNT(*) FROM request_activities WHERE created_at >= ? AND source != 'website') AS api_requests,
      (SELECT COUNT(*) FROM request_activities WHERE created_at >= ? AND is_error = TRUE) AS errors,
      (SELECT COUNT(*) FROM system_logs WHERE created_at >= ? AND level = 'critical') AS critical_errors,
      (SELECT COUNT(*) FROM github_repositories WHERE status = 'published') AS published_repositories,
      (SELECT COUNT(*) FROM github_repositories WHERE status = 'pending') AS pending_repositories,
      (SELECT COUNT(*) FROM github_repositories WHERE status = 'hidden') AS hidden_repositories,
      (SELECT COUNT(*) FROM blocked_ips WHERE is_active = TRUE) AS blocked_ips,
      (SELECT COUNT(*) FROM blocked_users WHERE is_active = TRUE) AS blocked_users
    `,
    [from, from, from, from, from],
  );
  const t = rowsOf(totalsResult)[0] || {};

  const [recentActivityResult] = await db.execute(
    "SELECT ra.*, ac.name AS client_name, vs.device_type, vs.browser, vs.country FROM request_activities ra LEFT JOIN api_clients ac ON ac.id = ra.api_client_id LEFT JOIN visitor_sessions vs ON vs.id = ra.visitor_session_id ORDER BY ra.created_at DESC LIMIT 10",
  );
  const recentActivity = rowsOf(recentActivityResult).map((r) => ({
    id: r.id,
    source: r.source,
    client: r.client_name ?? r.client_identifier,
    method: r.method,
    path: r.path ? `/${r.path}` : null,
    status: r.status,
    duration_ms: r.duration_ms,
    ip: r.ip,
    device: r.device_type,
    browser: r.browser,
    country: r.country,
    created_at: r.created_at instanceof Date ? r.created_at.toISOString() : r.created_at,
  }));

  const [recentLogsResult] = await db.execute(
    "SELECT id, uuid, level, category, message, source, created_at FROM system_logs WHERE level IN ('warning','error','critical') ORDER BY created_at DESC LIMIT 6",
  );
  const recentLogs = rowsOf(recentLogsResult).map((r) => ({
    id: r.id,
    uuid: r.uuid,
    level: r.level,
    category: r.category,
    message: r.message,
    source: r.source,
    created_at: r.created_at instanceof Date ? r.created_at.toISOString() : r.created_at,
  }));

  return NextResponse.json({
    range: { days, from: from.toISOString(), to: new Date().toISOString() },
    totals: {
      visitors: Number(t.visitors || 0),
      visitors_in_range: Number(t.visitors_in_range || 0),
      active_sessions: Number(t.active_sessions || 0),
      requests: Number(t.requests || 0),
      requests_today: Number(t.requests_today || 0),
      api_requests: Number(t.api_requests || 0),
      errors: Number(t.errors || 0),
      critical_errors: Number(t.critical_errors || 0),
      published_repositories: Number(t.published_repositories || 0),
      pending_repositories: Number(t.pending_repositories || 0),
      hidden_repositories: Number(t.hidden_repositories || 0),
      blocked_ips: Number(t.blocked_ips || 0),
      blocked_users: Number(t.blocked_users || 0),
    },
    charts: {
      requests: dailySeries(reqMap, days),
      visitors: dailySeries(visMap, days),
      errors: dailySeries(errMap, days),
      repositories: [],
      sources,
      top_pages: topPages,
      repository_statuses: repositoryStatuses,
    },
    recent_activity: recentActivity,
    recent_logs: recentLogs,
  });
}