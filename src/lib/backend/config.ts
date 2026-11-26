import type { BackendConfig, BackendDriver } from "./types";

function isPrivateHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "0.0.0.0") return true;
  if (/^10\./.test(host)) return true;
  if (/^192\.168\./.test(host)) return true;
  const match = host.match(/^172\.(\d+)\./);
  if (match) {
    const octet = Number(match[1]);
    if (octet >= 16 && octet <= 31) return true;
  }
  return false;
}

export function validateLaravelApiUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("LARAVEL_API_URL must be a valid URL.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("LARAVEL_API_URL must use HTTP or HTTPS.");
  }
  if (url.username || url.password) {
    throw new Error("LARAVEL_API_URL must not contain credentials.");
  }
  const allowPrivate = process.env.LARAVEL_ALLOW_PRIVATE === "true";
  const isProd = process.env.NODE_ENV === "production" || Boolean(process.env.VERCEL);
  if (isProd && !allowPrivate && isPrivateHost(url.hostname)) {
    throw new Error("LARAVEL_API_URL must not target a private or localhost address in production.");
  }
  return url.toString().replace(/\/+$/, "");
}

export function getBackendDriver(): BackendDriver {
  const raw = (process.env.BACKEND_DRIVER || "node").toLowerCase().trim();
  if (raw !== "node" && raw !== "laravel") {
    throw new Error(`Invalid BACKEND_DRIVER: ${raw}. Expected "node" or "laravel".`);
  }
  return raw as BackendDriver;
}

export function getBackendConfig(): BackendConfig {
  const driver = getBackendDriver();
  const laravelApiUrl = process.env.LARAVEL_API_URL?.trim();
  if (driver === "laravel") {
    if (!laravelApiUrl) throw new Error("LARAVEL_API_URL is required when BACKEND_DRIVER=laravel.");
    const validated = validateLaravelApiUrl(laravelApiUrl);
    return { driver, laravelApiUrl: validated };
  }
  if (laravelApiUrl) {
    validateLaravelApiUrl(laravelApiUrl);
  }
  return { driver, laravelApiUrl };
}

export function validateBackendConfig(): void {
  getBackendConfig();
}