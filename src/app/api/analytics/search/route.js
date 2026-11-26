import { createAnalyticsHandler } from "@/lib/server/analytics-service";
import { createDbPool } from "@/lib/server/db";

export const dynamic = "force-dynamic";

const db = process.env.DATABASE_URL ? createDbPool(process.env.DATABASE_URL) : null;

export async function POST(request) {
  const handler = createAnalyticsHandler(db);
  return handler(request, { type: "search" });
}