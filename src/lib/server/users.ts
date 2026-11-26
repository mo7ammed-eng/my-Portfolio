import { type Pool, type RowDataPacket } from "mysql2/promise";

export type AdminUserRecord = {
  id: string | number;
  email: string;
  passwordHash: string;
  isAdmin: boolean;
};

type UserRow = {
  id: string | number;
  email: string;
  password: string;
  is_admin: boolean | number;
};

export function createUserRepository(db: Pick<Pool, "execute">) {
  return {
    async findByEmail(email: string): Promise<AdminUserRecord | null> {
      const [rows] = await db.execute<RowDataPacket[]>(
        "SELECT id, email, password, is_admin FROM users WHERE email = ? AND is_admin = TRUE LIMIT 1",
        [email.toLowerCase()],
      );
      const row = rows[0] as UserRow | undefined;

      if (!row) return null;

      return {
        id: row.id,
        email: row.email,
        passwordHash: row.password,
        isAdmin: Boolean(row.is_admin),
      };
    },
    async updatePassword(userId: string | number, passwordHash: string): Promise<void> {
      await db.execute("UPDATE users SET password = ? WHERE id = ?", [passwordHash, userId]);
    },
  };
}