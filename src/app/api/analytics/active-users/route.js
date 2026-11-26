import { cookies } from "next/headers";
import { createAnalyticsHandler } from "@/lib/server/analytics-service";
import { createAdminGuard } from "@/lib/server/admin-guard";
import { createDbPool } from "@/lib/server/db";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

const db = process.env.DATABASE_URL ? createDbPool(process.env.DATABASE_URL) : null;
const isAdmin = createAdminGuard({
  jwtSecret: process.env.JWT_SECRET || "",
  getToken: async () => (await cookies()).get("admin_token")?.value,
});

export async function GET(request) {
  const admin = await isAdmin();
  const handler = createAnalyticsHandler(db);
  return handler(request, { type: "active", admin });
}