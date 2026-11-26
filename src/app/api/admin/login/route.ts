import { compare } from "bcryptjs";
import { createLoginHandler } from "@/lib/server/login-handler";
import { createDbPool } from "@/lib/server/db";
import { createUserRepository } from "@/lib/server/users";

const pool = process.env.DATABASE_URL
  ? createDbPool(process.env.DATABASE_URL)
  : null;
const users = pool ? createUserRepository(pool) : null;

export const POST = createLoginHandler({
  jwtSecret: process.env.JWT_SECRET || "",
  defaultEmail: process.env.ADMIN_EMAIL,
  findUserByEmail: async (email) =>
    users ? users.findByEmail(email) : null,
  verifyPassword: compare,
  isProduction: process.env.NODE_ENV === "production",
});
