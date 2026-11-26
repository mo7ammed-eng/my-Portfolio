import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createAdminGuard } from "@/lib/server/admin-guard";

export const dynamic = "force-dynamic";

const isAdmin = createAdminGuard({
  jwtSecret: process.env.JWT_SECRET || "",
  getToken: async () => (await cookies()).get("admin_token")?.value,
});

function randomState() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function GET(request) {
  if (!(await isAdmin())) return NextResponse.redirect(new URL("/admin/login", request.url));

  const clientId = process.env.GITHUB_CLIENT_ID;
  const clientSecret = process.env.GITHUB_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    return NextResponse.redirect(new URL("/admin/github?error=GitHub+OAuth+is+not+configured.", request.url));
  }

  const state = randomState();
  const redirectUri = process.env.GITHUB_REDIRECT_URI || new URL("/api/admin/github/callback", request.url).toString();
  const url = `https://github.com/login/oauth/authorize?${new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    scope: "read:user public_repo",
    state,
    allow_signup: "false",
  })}`;

  const res = NextResponse.redirect(url);
  res.cookies.set("github_oauth_state", state, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 600,
    path: "/",
  });
  return res;
}
