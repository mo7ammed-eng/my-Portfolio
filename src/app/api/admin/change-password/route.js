import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { compare, hash } from "bcryptjs";
import { createAdminGuard } from "@/lib/server/admin-guard";
import { createDbPool } from "@/lib/server/db";
import { createUserRepository } from "@/lib/server/users";
import { verifyAdminToken } from "@/lib/server/auth";
import { readJson } from "@/lib/server/request-utils";

export const dynamic = "force-dynamic";

const db = process.env.DATABASE_URL ? createDbPool(process.env.DATABASE_URL) : null;
const users = db ? createUserRepository(db) : null;
const jwtSecret = process.env.JWT_SECRET || "";
const isAdmin = createAdminGuard({
  jwtSecret,
  getToken: async () => (await cookies()).get("admin_token")?.value,
});

export async function POST(request) {
  if (!(await isAdmin())) {
    return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
  }
  if (!db || !users) {
    return NextResponse.json({ success: false, message: "Service unavailable" }, { status: 503 });
  }

  const token = (await cookies()).get("admin_token")?.value;
  const claims = await verifyAdminToken(token || "", jwtSecret);

  const user = await users.findByEmail(claims.email);
  if (!user) {
    return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
  }

  const parsed = await readJson(request);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data && typeof parsed.data === "object" && !Array.isArray(parsed.data) ? parsed.data : {};
  const currentPassword = String(body.current_password ?? "");
  const newPassword = String(body.new_password ?? "");
  if (!currentPassword || newPassword.length < 8) {
    return NextResponse.json({ success: false, message: "Validation failed" }, { status: 422 });
  }

  const valid = await compare(currentPassword, user.passwordHash);
  if (!valid) {
    return NextResponse.json({ success: false, message: "Current password is incorrect." }, { status: 422 });
  }

  const hashed = await hash(newPassword, 10);
  await users.updatePassword(user.id, hashed);

  return NextResponse.json({ success: true, message: "Password updated successfully." });
}