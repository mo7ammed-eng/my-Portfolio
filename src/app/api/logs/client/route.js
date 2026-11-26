import { NextResponse } from "next/server";
import { createDbPool } from "@/lib/server/db";
import { insertRecord } from "@/lib/server/sql-utils";

export const dynamic = "force-dynamic";

const db = process.env.DATABASE_URL ? createDbPool(process.env.DATABASE_URL) : null;

export async function POST(request) {
  if (!db) return NextResponse.json({ success: true }, { status: 202 });

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: true }, { status: 202 });
  }

  const level = ["debug", "info", "warning", "error"].includes(body?.level) ? body.level : "error";
  const message = String(body?.message ?? "").slice(0, 4000);
  if (!message) return NextResponse.json({ success: true }, { status: 202 });

  const context = body?.context && typeof body.context === "object" && !Array.isArray(body.context) ? body.context : {};

  await insertRecord((sql, values) => db.execute(sql, values), "system_logs", {
    uuid: crypto.randomUUID(),
    level,
    category: "frontend",
    message,
    exception_class: null,
    stack_trace: body?.stack_trace ? String(body.stack_trace).slice(0, 20000) : null,
    source: body?.source ? String(body.source).slice(0, 255) : "client",
    request_url: body?.url ? String(body.url).slice(0, 2048) : null,
    http_method: null,
    http_status: typeof body?.http_status === "number" ? body.http_status : null,
    user_id: null,
    ip:
      request.headers.get("x-real-ip") ||
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      null,
    user_agent: request.headers.get("user-agent") || null,
    context: JSON.stringify(context),
    occurred_at: new Date(),
  });

  return NextResponse.json({ success: true }, { status: 202 });
}