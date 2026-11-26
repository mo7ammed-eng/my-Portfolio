import { NextResponse, type NextRequest } from "next/server";
import { createAdminGuard } from "@/lib/server/admin-guard";
import { getBackendDriver, proxyToLaravel, validateLaravelApiUrl } from "@/lib/backend";

const rateLimitWindows = new Map<string, { count: number; reset: number }>();

async function checkRateLimit(key: string, limit: number, windowMs: number): Promise<boolean> {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (url && token) {
    try {
      const res = await fetch(`${url}/pipeline`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify([
          ["INCR", key],
          ["PEXPIRE", key, windowMs, "NX"],
        ]),
      });
      const data = await res.json();
      const count = Array.isArray(data) ? Number(data[0]?.result ?? 0) : 0;
      return count <= limit;
    } catch {
      // fall through to in-memory
    }
  }
  const now = Date.now();
  const entry = rateLimitWindows.get(key);
  if (!entry || entry.reset < now) {
    rateLimitWindows.set(key, { count: 1, reset: now + windowMs });
    return true;
  }
  entry.count += 1;
  return entry.count <= limit;
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  const driver = (() => {
    try {
      return getBackendDriver();
    } catch {
      return "node";
    }
  })();

  // Rate limiting for auth/admin routes
  if (pathname.startsWith("/api/admin/login") || pathname.startsWith("/api/admin")) {
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown";
    const limit = pathname.startsWith("/api/admin/login") ? 10 : 100;
    const windowMs = 60_000;
    const allowed = await checkRateLimit(`rl:${ip}:${pathname.startsWith("/api/admin/login") ? "login" : "admin"}`, limit, windowMs);
    if (!allowed) {
      return NextResponse.json({ error: "Too many requests" }, { status: 429, headers: { "Retry-After": "60" } });
    }
  }

  if (driver === "laravel" && pathname.startsWith("/api")) {
    let validatedUrl: string;
    try {
      validatedUrl = validateLaravelApiUrl(process.env.LARAVEL_API_URL || "");
    } catch {
      return NextResponse.json({ error: "Invalid LARAVEL_API_URL" }, { status: 500 });
    }
    return proxyToLaravel(request, { laravelApiUrl: validatedUrl });
  }

  if (pathname.startsWith("/admin") && pathname !== "/admin/login") {
    const isAdmin = await createAdminGuard({
      jwtSecret: process.env.JWT_SECRET || "",
      getToken: () => request.cookies.get("admin_token")?.value,
    })();

    if (!isAdmin) {
      const response = NextResponse.redirect(new URL("/admin/login", request.url));
      response.cookies.delete("admin_token");
      return response;
    }

    return NextResponse.next();
  }

  const userAgent = (request.headers.get("user-agent") || "").toLowerCase();
  const isBot =
    /bot|crawl|spider|slurp|googlebot|bingbot|yandex|baidu|duckduck|facebookexternalhit|twitterbot|linkedinbot|embedly|quora|pinterest|redditbot|applebot|gptbot|chatgpt-user|google-extended|anthropic|claudebot|perplexitybot|bytespider|ccbot|cohere-ai|ia_archiver|semrush|ahrefsbot|dotbot|rogerbot|seznambot|sogou|exabot|petalbot|mj12bot/i.test(
      userAgent,
    );

  const skip =
    isBot ||
    pathname === "/coming-soon" ||
    pathname.startsWith("/admin") ||
    pathname.startsWith("/api") ||
    pathname.startsWith("/_next") ||
    pathname.includes(".");

  if (!skip) {
    const bypass = request.cookies.get("cs_bypass")?.value;
    const comingSoonPassword = process.env.COMING_SOON_PASSWORD;

    if (!comingSoonPassword || bypass !== comingSoonPassword) {
      try {
        let response;
        if (driver === "laravel") {
          const api = process.env.LARAVEL_API_URL || "http://127.0.0.1:8000/api";
          response = await fetch(`${api}/settings/site/coming_soon`, { cache: "no-store" });
        } else {
          response = await fetch(new URL("/api/settings?scope=site&key=coming_soon", request.url), { cache: "no-store" });
        }
        const row = await response.json();
        if (row?.value === true || row?.value === "true") {
          return NextResponse.redirect(new URL("/coming-soon", request.url));
        }
      } catch {
        return NextResponse.next();
      }
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.png$|.*\\.jpg$|.*\\.svg$|.*\\.ico$).*)",
  ],
};
