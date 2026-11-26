export * from "./types";
export * from "./config";
export { proxyToLaravel } from "./laravel-adapter";

export function isLaravelDriver(): boolean {
  try {
    return (process.env.BACKEND_DRIVER || "node").toLowerCase().trim() === "laravel";
  } catch {
    return false;
  }
}