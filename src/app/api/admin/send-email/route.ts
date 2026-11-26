import { cookies } from "next/headers";
import { Resend } from "resend";
import { createAdminEmailHandler } from "@/lib/server/admin-email-handler";
import { createAdminGuard } from "@/lib/server/admin-guard";
import { createDbPool } from "@/lib/server/db";
import { insertRecord, headerOf } from "@/lib/server/sql-utils";

const db = process.env.DATABASE_URL ? createDbPool(process.env.DATABASE_URL) : null;
const resend = process.env.RESEND_API_KEY
  ? new Resend(process.env.RESEND_API_KEY)
  : null;

export const POST = createAdminEmailHandler({
  requireAdmin: createAdminGuard({
    jwtSecret: process.env.JWT_SECRET || "",
    getToken: async () => (await cookies()).get("admin_token")?.value,
  }),
  sendEmail: resend
    ? async (email) => {
        const { data, error } = await resend.emails.send(email);
        if (error) throw new Error(error.message);
        return { id: data?.id ?? null };
      }
    : undefined,
  saveSentMessage: async (message) => {
    if (!db) return null;
    const [result] = await insertRecord(
      (sql, values) => db.execute(sql, values),
      "contact_messages",
      {
        name: message.name,
        email: message.email,
        message: message.message,
        ip: "",
        read: false,
      },
    );
    return headerOf(result)?.insertId ?? null;
  },
  markMessageRead: async (id) => {
    if (!db || id === null || id === undefined) return;
    await db.execute("UPDATE contact_messages SET `read` = TRUE WHERE id = ?", [Number(id)]);
  },
});
