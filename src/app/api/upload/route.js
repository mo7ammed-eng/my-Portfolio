import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { createAdminGuard } from "@/lib/server/admin-guard";

export const dynamic = "force-dynamic";

const isAdmin = createAdminGuard({
  jwtSecret: process.env.JWT_SECRET || "",
  getToken: async () => (await cookies()).get("admin_token")?.value,
});

const ALLOWED = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/svg+xml",
  "image/avif",
  "video/mp4",
  "video/webm",
  "video/quicktime",
]);

export async function POST(request) {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const token = process.env.BLOB_READ_WRITE_TOKEN;
  if (!token) {
    return NextResponse.json({ error: "Upload service unavailable" }, { status: 503 });
  }

  const formData = await request.formData();
  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "No file" }, { status: 400 });
  }
  if (!ALLOWED.has(file.type)) {
    return NextResponse.json({ error: "Only images and videos allowed." }, { status: 422 });
  }
  if (file.size > 50 * 1024 * 1024) {
    return NextResponse.json({ error: "Max 50 MB" }, { status: 400 });
  }

  const isVideo = file.type.startsWith("video/");
  const dir = isVideo ? "uploads/videos" : "uploads/images";
  const ext = (file.name.split(".").pop() || "").toLowerCase();
  const name = `${crypto.randomUUID()}${ext ? `.${ext}` : ""}`;
  const pathname = `${dir}/${name}`;

  const response = await fetch(`https://blob.vercel-storage.com/${pathname}`, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${token}`,
      "x-content-type": file.type,
      "x-add-random-suffix": "0",
    },
    body: file,
  });

  if (!response.ok) {
    return NextResponse.json({ error: "Upload failed" }, { status: 500 });
  }

  const data = await response.json();
  return NextResponse.json(
    {
      success: true,
      url: data.url,
      path: data.pathname ?? pathname,
    },
    { status: 201 },
  );
}