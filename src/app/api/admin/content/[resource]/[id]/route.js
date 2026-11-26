import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { createContentHandler } from "@/lib/server/content-service";
import { createAdminGuard } from "@/lib/server/admin-guard";
import { createDbPool } from "@/lib/server/db";

export const dynamic = "force-dynamic";

const db = process.env.DATABASE_URL ? createDbPool(process.env.DATABASE_URL) : null;
const isAdmin = createAdminGuard({
  jwtSecret: process.env.JWT_SECRET || "",
  getToken: async () => (await cookies()).get("admin_token")?.value,
});

export async function GET(request, { params }) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { resource, id } = await params;
  const handler = createContentHandler(db);
  return handler(request, { resource, id, admin: true, all: true, includeImages: true });
}

export async function PATCH(request, { params }) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { resource, id } = await params;
  const handler = createContentHandler(db);
  return handler(request, { resource, id, admin: true });
}

export async function DELETE(request, { params }) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { resource, id } = await params;
  const handler = createContentHandler(db);
  return handler(request, { resource, id, admin: true });
}