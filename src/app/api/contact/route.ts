import { Resend } from "resend";
import { createContactHandler } from "@/lib/server/contact-handler";
import { createDbPool } from "@/lib/server/db";
import { insertRecord, headerOf } from "@/lib/server/sql-utils";

export const dynamic = "force-dynamic";

const db = process.env.DATABASE_URL ? createDbPool(process.env.DATABASE_URL) : null;
const resend = process.env.RESEND_API_KEY
  ? new Resend(process.env.RESEND_API_KEY)
  : null;
const adminEmail = process.env.ADMIN_EMAIL || "";

async function saveContact(input: { name: string; email: string; message: string }, context: { ip: string; userAgent: string }) {
  if (!db) return { ok: false, status: 0, data: null };
  const [countResult] = await db.execute(
    "SELECT COUNT(*) AS total FROM contact_messages WHERE ip = ? AND created_at >= DATE_SUB(NOW(), INTERVAL 1 DAY)",
    [context.ip],
  );
  const total = Number((countResult as { total?: number }[])[0]?.total ?? 0);
  if (total >= 5) {
    return { ok: false, status: 429, data: { error: "Too many messages today. Please try again later." } };
  }
  const [result] = await insertRecord(
    (sql, values) => db.execute(sql, values),
    "contact_messages",
    {
      name: input.name,
      email: input.email,
      message: input.message,
      ip: context.ip,
      read: false,
    },
  );
  const id = Number(headerOf(result)?.insertId ?? 0);
  return { ok: true, status: 201, data: { id } };
}

export const POST = createContactHandler({
  adminEmail,
  saveContact,
  sendEmail:
    resend && adminEmail
      ? async (email) => {
          const { error } = await resend.emails.send(email);
          if (error) throw new Error(error.message);
        }
      : undefined,
});