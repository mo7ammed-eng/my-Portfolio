import { NextResponse } from "next/server";
import { createDbPool } from "@/lib/server/db";
import { rowsOf } from "@/lib/server/sql-utils";

export const dynamic = "force-dynamic";

const db = process.env.DATABASE_URL ? createDbPool(process.env.DATABASE_URL) : null;

export async function GET() {
  if (!db) return NextResponse.json({ languages: [] });
  const [result] = await db.execute(
    "SELECT language, COUNT(*) AS count FROM github_repositories WHERE status = 'published' AND visibility = 'public' AND language IS NOT NULL GROUP BY language ORDER BY count DESC",
  );
  return NextResponse.json({
    languages: rowsOf(result).map((r) => ({ language: r.language, count: Number(r.count || 0) })),
  });
}