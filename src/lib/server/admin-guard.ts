import { verifyAdminToken } from "./auth";

type AdminGuardDeps = {
  jwtSecret: string;
  getToken: () => string | undefined | Promise<string | undefined>;
};

export function createAdminGuard(deps: AdminGuardDeps) {
  return async function isAdmin(): Promise<boolean> {
    const token = await deps.getToken();
    if (!token || !deps.jwtSecret) return false;

    try {
      await verifyAdminToken(token, deps.jwtSecret);
      return true;
    } catch {
      return false;
    }
  };
}
