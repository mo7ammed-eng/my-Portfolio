import { z } from "zod";
import type { DbClient, SqlValue } from "./db";
import { apiSuccess, apiUnauthorized, routeError } from "./http";
import { readJson, stringParam, validationResponse } from "./request-utils";
import { insertRecord, parseJson, rowsOf, toDbValue, type DbRow } from "./sql-utils";

const visitSchema = z.object({
  page: z.string().max(191).nullish(),
  referrer: z.string().max(2048).nullish(),
  source: z.string().max(191).nullish(),
});

const clickSchema = z.object({
  label: z.string().max(191).nullish(),
  url: z.string().max(2048).nullish(),
  page: z.string().max(191).nullish(),
});

const searchSchema = z.object({
  query: z.string().trim().min(1).max(255),
});

const sessionSchema = z.object({
  sessionId: z.string().trim().min(1).max(128),
  page: z.string().max(191).nullish(),
});

export type AnalyticsContext = {
  type: "visit" | "click" | "search" | "ping" | "leave" | "active" | "stats";
  admin?: boolean;
  requireAdmin?: boolean;
};

function requestIp(request: Request): string {
  return (
    request.headers.get("x-real-ip") ||
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    ""
  );
}

function numberValue(value: unknown): number {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

function searchTerms(referrer: string | null | undefined): string[] {
  if (!referrer) return [];
  try {
    const url = new URL(referrer);
    const host = url.hostname.toLowerCase();
    if (!/(google\.|bing\.|yahoo\.|duckduckgo\.)/.test(host)) return [];
    const query = url.searchParams.get("q") || url.searchParams.get("p");
    return query ? [query.slice(0, 100)] : [];
  } catch {
    return [];
  }
}

function classifySource(referrer: string | null | undefined, userAgent: string): string {
  if (referrer) {
    try {
      return new URL(referrer).hostname;
    } catch {
      return "direct";
    }
  }
  const match = userAgent.match(/GPTBot|ClaudeBot|PerplexityBot|Googlebot|Bingbot/i);
  return match ? match[0].toLowerCase() : "direct";
}

async function readActiveSessions(db: DbClient): Promise<Record<string, Record<string, unknown>>> {
  const [result] = await db.execute<DbRow[]>(
    "SELECT value FROM site_settings WHERE key = ? LIMIT 1",
    ["active_sessions"],
  );
  const value = parseJson(rowsOf(result)[0]?.value);
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, Record<string, unknown>>)
    : {};
}

async function writeActiveSessions(
  db: DbClient,
  sessions: Record<string, Record<string, unknown>>,
): Promise<void> {
  await db.execute(
    "INSERT INTO site_settings (key, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value)",
    ["active_sessions", JSON.stringify(sessions)],
  );
}

async function recordSearch(db: DbClient, query: string): Promise<void> {
  await db.execute(
    "INSERT INTO searches (query, count, last_searched) VALUES (?, 1, NOW()) ON DUPLICATE KEY UPDATE count = count + 1, last_searched = NOW()",
    [query],
  );
}

function periodClause(request: Request): { sql: string; values: SqlValue[] } {
  const month = stringParam(request, "month");
  const year = stringParam(request, "year");
  if (!month || !year) return { sql: "", values: [] };
  return {
    sql: " AND MONTH(created_at) = ? AND YEAR(created_at) = ?",
    values: [Number(month), Number(year)],
  };
}

export function createAnalyticsHandler(db: DbClient) {
  return async function analyticsHandler(
    request: Request,
    context: AnalyticsContext,
  ): Promise<Response> {
    try {
      if (context.type === "stats" && context.requireAdmin && !context.admin) {
        return apiUnauthorized();
      }

      const method = request.method.toUpperCase();
      const parsedBody =
        method === "GET" || method === "HEAD"
          ? { ok: true as const, data: undefined }
          : await readJson(request);
      if (!parsedBody.ok) return parsedBody.response;

      if (context.type === "visit") {
        const parsed = visitSchema.safeParse(parsedBody.data);
        if (!parsed.success) return validationResponse(parsed.error);

        const { page, referrer, source } = parsed.data;
        const userAgent = request.headers.get("user-agent") || "";
        const ip = requestIp(request);
        const country =
          request.headers.get("x-vercel-ip-country") ||
          request.headers.get("cf-ipcountry") ||
          "";
        const city = request.headers.get("x-vercel-ip-city") || "";

        for (const term of searchTerms(referrer)) await recordSearch(db, term);

        await insertRecord((sql, values) => db.execute(sql, values), "visits", {
          page: toDbValue(page ?? "/", "string"),
          referrer: toDbValue(referrer ?? "", "string"),
          useragent: userAgent,
          ip,
          country,
          city,
          source: source || classifySource(referrer, userAgent),
        });

        return apiSuccess({ success: true });
      }

      if (context.type === "click") {
        const parsed = clickSchema.safeParse(parsedBody.data);
        if (!parsed.success) return validationResponse(parsed.error);

        await insertRecord((sql, values) => db.execute(sql, values), "ad_clicks", {
          label: parsed.data.label ?? null,
          url: parsed.data.url ?? null,
          page: parsed.data.page ?? null,
        });
        return apiSuccess({ success: true });
      }

      if (context.type === "search") {
        const parsed = searchSchema.safeParse(parsedBody.data);
        if (!parsed.success) return validationResponse(parsed.error);
        await recordSearch(db, parsed.data.query);
        return apiSuccess({ success: true });
      }

      if (context.type === "ping") {
        const parsed = sessionSchema.safeParse(parsedBody.data);
        if (!parsed.success) return validationResponse(parsed.error);
        const sessions = await readActiveSessions(db);
        const now = Date.now();
        const previous = sessions[parsed.data.sessionId] ?? {};
        const pruned: Record<string, Record<string, unknown>> = {};

        for (const [id, session] of Object.entries(sessions)) {
          const lastSeen = Date.parse(String(session.lastSeen ?? 0));
          if (Number.isFinite(lastSeen) && now - lastSeen < 60_000) {
            pruned[id] = session;
          }
        }

        pruned[parsed.data.sessionId] = {
          ...previous,
          lastSeen: new Date(now).toISOString(),
          page: parsed.data.page ?? "/",
          startedAt: previous.startedAt ?? new Date(now).toISOString(),
        };
        await writeActiveSessions(db, pruned);
        return apiSuccess({ success: true });
      }

      if (context.type === "leave") {
        const parsed = z
          .object({ sessionId: z.string().trim().min(1).max(128) })
          .safeParse(parsedBody.data);
        if (!parsed.success) return validationResponse(parsed.error);
        const sessions = await readActiveSessions(db);
        delete sessions[parsed.data.sessionId];
        await writeActiveSessions(db, sessions);
        return apiSuccess({ success: true });
      }

      if (context.type === "active") {
        const sessions = await readActiveSessions(db);
        const now = Date.now();
        const count = Object.values(sessions).filter((session) => {
          const lastSeen = Date.parse(String(session.lastSeen ?? 0));
          return Number.isFinite(lastSeen) && now - lastSeen < 15_000;
        }).length;
        return apiSuccess({ success: true, count });
      }

      const period = periodClause(request);
      const [visitsCountResult] = await db.execute<DbRow[]>(
        `SELECT COUNT(*) AS total FROM visits WHERE 1 = 1${period.sql}`,
        period.values,
      );
      const [clicksResult] = await db.execute<DbRow[]>(
        `SELECT label AS _id, COUNT(*) AS total FROM ad_clicks WHERE label IS NOT NULL${period.sql.replace(" AND ", " AND ")} GROUP BY label ORDER BY total DESC`,
        period.values,
      );

      const clicksByLabel = rowsOf(clicksResult).map((row) => ({
        _id: row._id ?? row.label,
        count: numberValue(row.total ?? row.count),
      }));

      if (!context.admin) {
        return apiSuccess({
          totalVisits: numberValue(rowsOf(visitsCountResult)[0]?.total),
          totalDownloads: clicksByLabel
            .filter((item) => item._id === "Open Source Repository")
            .reduce((sum, item) => sum + item.count, 0),
          clicksByLabel,
        });
      }

      const [clicksCountResult] = await db.execute<DbRow[]>(
        `SELECT COUNT(*) AS total FROM ad_clicks WHERE 1 = 1${period.sql}`,
        period.values,
      );
      const [todayResult] = await db.execute<DbRow[]>(
        "SELECT COUNT(*) AS total FROM visits WHERE DATE(created_at) = CURDATE()",
      );
      const [reviewsResult] = await db.execute<DbRow[]>(
        "SELECT COUNT(*) AS total FROM testimonials",
      );
      const [messagesResult] = await db.execute<DbRow[]>(
        "SELECT COUNT(*) AS total FROM contact_messages",
      );
      const [visitsByPageResult] = await db.execute<DbRow[]>(
        `SELECT page AS _id, COUNT(*) AS count FROM visits WHERE page IS NOT NULL${period.sql} GROUP BY page ORDER BY count DESC`,
        period.values,
      );
      const [visitsBySourceResult] = await db.execute<DbRow[]>(
        `SELECT COALESCE(source, 'direct') AS source, COUNT(*) AS count FROM visits WHERE 1 = 1${period.sql} GROUP BY COALESCE(source, 'direct') ORDER BY count DESC`,
        period.values,
      );
      const [visitsByCountryResult] = await db.execute<DbRow[]>(
        `SELECT country, COUNT(*) AS count FROM visits WHERE country IS NOT NULL${period.sql} GROUP BY country ORDER BY count DESC`,
        period.values,
      );
      const [visitsPerDayResult] = await db.execute<DbRow[]>(
        `SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS _id, COUNT(*) AS count FROM visits WHERE created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)${period.sql} GROUP BY _id ORDER BY _id`,
        period.values,
      );
      const [searchesResult] = await db.execute<DbRow[]>(
        "SELECT query, count FROM searches ORDER BY count DESC LIMIT 10",
      );
      const [recentVisitsResult] = await db.execute<DbRow[]>(
        `SELECT page, referrer, useragent, city, country, created_at FROM visits WHERE 1 = 1${period.sql} ORDER BY created_at DESC LIMIT 50`,
        period.values,
      );
      const [aiVisitsResult] = await db.execute<DbRow[]>(
        `SELECT COALESCE(source, referrer) AS source, COUNT(*) AS count FROM visits WHERE (source IN ('chatgpt.com', 'chat.openai.com', 'claude.ai', 'gemini.google.com', 'perplexity.ai', 'copilot.microsoft.com') OR referrer LIKE '%chatgpt%' OR referrer LIKE '%claude%' OR referrer LIKE '%perplexity%' OR useragent LIKE '%GPTBot%' OR useragent LIKE '%ClaudeBot%')${period.sql} GROUP BY COALESCE(source, referrer) ORDER BY count DESC`,
        period.values,
      );

      return apiSuccess({
        totalVisits: numberValue(rowsOf(visitsCountResult)[0]?.total),
        todayVisits: numberValue(rowsOf(todayResult)[0]?.total),
        totalClicks: numberValue(rowsOf(clicksCountResult)[0]?.total),
        totalDownloads: clicksByLabel
          .filter((item) => item._id === "Open Source Repository")
          .reduce((sum, item) => sum + item.count, 0),
        totalReviews: numberValue(rowsOf(reviewsResult)[0]?.total),
        totalMessages: numberValue(rowsOf(messagesResult)[0]?.total),
        topSearches: rowsOf(searchesResult).map((row) => ({
          query: row.query,
          count: numberValue(row.count),
        })),
        recentVisits: rowsOf(recentVisitsResult).map((row) => ({
          page: row.page,
          referrer: row.referrer,
          useragent: row.useragent,
          user_agent: row.useragent,
          city: row.city,
          country: row.country,
          createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at,
        })),
        clicksByLabel,
        visitsByPage: rowsOf(visitsByPageResult).map((row) => ({
          _id: row._id,
          count: numberValue(row.count),
        })),
        visitsBySource: rowsOf(visitsBySourceResult).map((row) => ({
          source: row.source,
          count: numberValue(row.count),
        })),
        aiVisits: rowsOf(aiVisitsResult),
        visitsPerDay: rowsOf(visitsPerDayResult).map((row) => ({
          _id: row._id,
          count: numberValue(row.count),
        })),
        visitsByCountry: rowsOf(visitsByCountryResult).map((row) => ({
          country: row.country,
          count: numberValue(row.count),
        })),
      });
    } catch (error) {
      if (error instanceof z.ZodError) return validationResponse(error);
      return routeError(error);
    }
  };
}
