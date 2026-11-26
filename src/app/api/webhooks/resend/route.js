import { NextResponse } from "next/server";
import { createDbPool } from "@/lib/server/db";
import { insertRecord } from "@/lib/server/sql-utils";

export const dynamic = "force-dynamic";

const db = process.env.DATABASE_URL ? createDbPool(process.env.DATABASE_URL) : null;

export async function POST(request) {
  try {
    const body = await request.json();

    if (body?.type !== "email.received") {
      return NextResponse.json({ error: "Ignored: Not an email.received event" }, { status: 400 });
    }

    const { from, subject, text, html } = body.data || {};

    let name = "Unknown Sender";
    let email = from || "";
    const match = String(from || "").match(/(.*)<(.*)>/);
    if (match) {
      name = match[1].trim().replace(/^"|"$/g, "") || "Unknown Sender";
      email = match[2].trim();
    }

    const messageBody = text || html || "[No content]";
    const fullMessage = `SUBJECT: ${subject || "No Subject"}\n\n${messageBody}`;

    if (db) {
      await insertRecord((sql, values) => db.execute(sql, values), "contact_messages", {
        name,
        email,
        message: fullMessage,
        ip: "",
        read: false,
      });
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("Webhook processing error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}