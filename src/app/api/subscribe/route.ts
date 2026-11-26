import { NextResponse } from "next/server";
import { createDbPool } from "@/lib/server/db";

export const dynamic = "force-dynamic";

const db = process.env.DATABASE_URL ? createDbPool(process.env.DATABASE_URL) : null;

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const email = String(body?.email ?? "").trim();

    if (!email || !email.includes("@")) {
      return NextResponse.json({ error: "Invalid email address" }, { status: 400 });
    }

    if (!db) {
      return NextResponse.json({ error: "Subscription service unavailable" }, { status: 503 });
    }

    const [existing] = await db.execute("SELECT id FROM subscribers WHERE email = ? LIMIT 1", [email]);
    if (Array.isArray(existing) && existing.length) {
      return NextResponse.json({ success: true, message: "Already subscribed!" }, { status: 200 });
    }

    await db.execute("INSERT INTO subscribers (email, created_at, updated_at) VALUES (?, NOW(), NOW())", [email]);

    return NextResponse.json({ success: true, message: "Subscribed!" }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Failed" }, { status: 500 });
  }
}