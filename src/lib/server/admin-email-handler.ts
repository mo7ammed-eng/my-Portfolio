import { z } from "zod";
import { renderAdminEmail } from "./email-template";
import { apiError, apiSuccess } from "./http";

type Attachment = {
  filename: string;
  content: Buffer;
};

type AdminEmail = {
  from: string;
  to: string;
  subject: string;
  html: string;
  attachments?: Attachment[];
};

type SentMessage = {
  name: string;
  email: string;
  message: string;
};

type AdminEmailHandlerDeps = {
  requireAdmin: () => Promise<boolean>;
  sendEmail?: (email: AdminEmail) => Promise<{ id?: string | null }>;
  saveSentMessage: (message: SentMessage) => Promise<string | number | null | undefined>;
  markMessageRead: (id: string | number) => Promise<void>;
};

const emailFieldsSchema = z.object({
  to: z.string().trim().email(),
  subject: z.string().trim().min(1),
  message: z.string().trim().min(1),
});

export function createAdminEmailHandler(deps: AdminEmailHandlerDeps) {
  return async function adminEmailHandler(request: Request): Promise<Response> {
    if (!(await deps.requireAdmin())) {
      return apiError("UNAUTHORIZED", "Unauthorized", 401);
    }

    if (!deps.sendEmail) {
      return apiError(
        "EMAIL_NOT_CONFIGURED",
        "Email is not configured (missing RESEND_API_KEY)",
        503,
      );
    }

    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return apiError("INVALID_FORM_DATA", "Invalid form data", 400);
    }

    const parsed = emailFieldsSchema.safeParse({
      to: form.get("to"),
      subject: form.get("subject"),
      message: form.get("message"),
    });

    if (!parsed.success) {
      return apiError("VALIDATION_ERROR", "Missing required fields", 400);
    }

    const file = form.get("file");
    const attachments =
      file instanceof File && file.size > 0
        ? [{ filename: file.name, content: Buffer.from(await file.arrayBuffer()) }]
        : undefined;

    let result: { id?: string | null };
    try {
      result = await deps.sendEmail({
        from: "Mohammed Waleed <support@mohammedwaleed.dev>",
        to: parsed.data.to,
        subject: parsed.data.subject,
        html: renderAdminEmail(parsed.data.message),
        attachments,
      });
    } catch {
      return apiError("EMAIL_DELIVERY_FAILED", "Internal server error", 500);
    }

    try {
      const savedId = await deps.saveSentMessage({
        name: "Sent by Mohammed Waleed",
        email: parsed.data.to,
        message: `SUBJECT: ${parsed.data.subject}\n\n${parsed.data.message}`,
      });
      if (savedId !== undefined && savedId !== null) {
        await deps.markMessageRead(savedId);
      }
    } catch {
      return apiSuccess({ success: true, data: result }, 200);
    }

    return apiSuccess({ success: true, data: result }, 200);
  };
}
