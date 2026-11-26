import { z } from "zod";
import { createAdminToken } from "./auth";
import { apiError, apiSuccess } from "./http";

type AdminUser = {
  id: string | number;
  email: string;
  passwordHash: string;
  isAdmin: boolean;
};

type LoginHandlerDeps = {
  jwtSecret: string;
  defaultEmail?: string;
  findUserByEmail: (email: string) => Promise<AdminUser | null>;
  verifyPassword: (password: string, hash: string) => Promise<boolean>;
  isProduction: boolean;
};

const loginSchema = z.object({
  email: z.string().trim().email().optional(),
  password: z.string().min(1),
});

export function createLoginHandler(deps: LoginHandlerDeps) {
  return async function loginHandler(request: Request): Promise<Response> {
    let payload: unknown;
    try {
      payload = await request.json();
    } catch {
      return apiError("INVALID_CREDENTIALS", "Invalid password", 401);
    }

    const parsed = loginSchema.safeParse(payload);
    if (!parsed.success) {
      return apiError("INVALID_CREDENTIALS", "Invalid password", 401);
    }

    const email = parsed.data.email ?? deps.defaultEmail;
    if (!email) {
      return apiError("INVALID_CREDENTIALS", "Invalid password", 401);
    }

    const user = await deps.findUserByEmail(email.toLowerCase());
    if (!user || !user.isAdmin) {
      return apiError("INVALID_CREDENTIALS", "Invalid password", 401);
    }

    const validPassword = await deps.verifyPassword(
      parsed.data.password,
      user.passwordHash,
    );
    if (!validPassword) {
      return apiError("INVALID_CREDENTIALS", "Invalid password", 401);
    }

    const token = await createAdminToken(user.email, deps.jwtSecret);
    const secure = deps.isProduction ? " Secure;" : "";
    const cookie = `admin_token=${token}; Path=/; HttpOnly;${secure} SameSite=Strict; Max-Age=604800`;

    const response = apiSuccess({ success: true });
    response.headers.set("Set-Cookie", cookie);
    return response;
  };
}
