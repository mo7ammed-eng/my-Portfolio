import { z } from "zod";
import { renderContactEmail } from "./email-template";
import { apiError, apiSuccess } from "./http";

type ContactInput = {
  name: string;
  email: string;
  message: string;
};

type StoreResult = {
  ok: boolean;
  status: number;
  data?: { error?: string; message?: string } | null;
};

type ContactEmail = {
  from: string;
  to: string;
  replyTo: string;
  subject: string;
  html: string;
};

type ContactHandlerDeps = {
  adminEmail: string;
  saveContact: (
    input: ContactInput,
    context: { ip: string; userAgent: string },
  ) => Promise<StoreResult>;
  sendEmail?: (email: ContactEmail) => Promise<void>;
};

const contactSchema = z.object({
  name: z.string().trim().min(1),
  email: z.string().trim().email(),
  message: z.string().trim().min(1),
});

function clientContext(request: Request) {
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "0.0.0.0";

  return { ip, userAgent: request.headers.get("user-agent") || "" };
}

export function createContactHandler(deps: ContactHandlerDeps) {
  return async function contactHandler(request: Request): Promise<Response> {
    let payload: unknown;
    try {
      payload = await request.json();
    } catch {
      return apiError("INVALID_JSON", "Invalid request body", 400);
    }

    const parsed = contactSchema.safeParse(payload);
    if (!parsed.success) {
      return apiError("VALIDATION_ERROR", "All fields are required", 400);
    }

    const input = parsed.data;
    const stored = await deps.saveContact(input, clientContext(request));

    if (stored.status === 429) {
      return apiError(
        "RATE_LIMITED",
        stored.data?.error || "Too many messages today. Try again tomorrow.",
        429,
      );
    }

    if (stored.status === 422) {
      return apiError(
        "VALIDATION_ERROR",
        stored.data?.message || "Please check the form and try again.",
        422,
      );
    }

    if (stored.status === 0 || !stored.ok) {
      return apiError(
        "SERVICE_UNAVAILABLE",
        "Backend unavailable. Please try again later.",
        503,
      );
    }

    if (deps.sendEmail) {
      try {
        await deps.sendEmail({
          from: "Portfolio Contact <support@mohammedwaleed.dev>",
          to: deps.adminEmail,
          replyTo: input.email,
          subject: `New message from ${input.name}`,
          html: renderContactEmail(input),
        });
      } catch {
        return apiSuccess({ success: true }, 201);
      }
    }

    return apiSuccess({ success: true }, 201);
  };
}
