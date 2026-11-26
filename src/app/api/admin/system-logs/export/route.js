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
  if (!db) return new NextResponse("", { status: 200, headers: { "Content-Type": "text/csv" } });

  const [result] = await db.execute("SELECT * FROM system_logs ORDER BY created_at DESC LIMIT 1000");
  const rows = rowsOf(result);
  const header = "id,level,category,message,created_at\n";
  const body = rows.map((r) => `${r.id},"${String(r.level)}","${String(r.category)}","${String(r.message).replace(/"/g, '""')}","${r.created_at}"`).join("\n");
  return new NextResponse(header + body, {
    status: 200,
    headers: { "Content-Type": "text/csv", "Content-Disposition": "attachment; filename=system-logs.csv" },
  });
}