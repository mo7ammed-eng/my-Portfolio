import { cookies } from "next/headers";
import { createSettingsHandler } from "@/lib/server/settings-service";
import { createAdminGuard } from "@/lib/server/admin-guard";
import { createDbPool } from "@/lib/server/db";

export const dynamic = "force-dynamic";

const db = process.env.DATABASE_URL ? createDbPool(process.env.DATABASE_URL) : null;
const isAdmin = createAdminGuard({
  jwtSecret: process.env.JWT_SECRET || "",
  getToken: async () => (await cookies()).get("admin_token")?.value,
});

export async function GET(request) {
  const admin = await isAdmin();
  const handler = createSettingsHandler(db);
  return handler(request, { admin });
}

export async function PATCH(request) {
  const admin = await isAdmin();
  const handler = createSettingsHandler(db);
  return handler(request, { admin });
}

export async function PUT(request) {
  const admin = await isAdmin();
  const handler = createSettingsHandler(db);
  return handler(request, { admin });
}

export async function POST(request) {
  const admin = await isAdmin();
  const handler = createSettingsHandler(db);
  return handler(request, { admin });
}