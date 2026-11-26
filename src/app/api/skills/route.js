import { createContentHandler } from "@/lib/server/content-service";
import { createDbPool } from "@/lib/server/db";

export const dynamic = "force-dynamic";

const db = process.env.DATABASE_URL ? createDbPool(process.env.DATABASE_URL) : null;

export async function GET(request) {
  const handler = createContentHandler(db);
  return handler(request, { resource: "skills", nested: true });
}