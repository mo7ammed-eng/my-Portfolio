import { describe, expect, it, vi } from "vitest";
import { createAdminEmailHandler } from "./admin-email-handler";

type Deps = Parameters<typeof createAdminEmailHandler>[0];

function makeDeps(overrides: Partial<Deps> = {}): Deps {
  return {
    requireAdmin: vi.fn().mockResolvedValue(true),
    sendEmail: vi.fn().mockResolvedValue({ id: "email-1" }),
    saveSentMessage: vi.fn().mockResolvedValue(42),
    markMessageRead: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

function makeRequest(message: string) {
  const form = new FormData();
  form.set("to", "recipient@example.com");
  form.set("subject", "Portfolio update");
  form.set("message", message);

  return new Request("https://mohammedwaleed.dev/api/admin/send-email", {
    method: "POST",
    body: form,
  });
}

describe("createAdminEmailHandler", () => {
  it("rejects unauthenticated requests before sending", async () => {
    const deps = makeDeps({
      requireAdmin: vi.fn().mockResolvedValue(false),
    });

    const response = await createAdminEmailHandler(deps)(makeRequest("Hello"));

    expect(response.status).toBe(401);
    expect(deps.sendEmail).not.toHaveBeenCalled();
    expect(deps.saveSentMessage).not.toHaveBeenCalled();
  });

  it("escapes the message and records sent mail in history", async () => {
    const deps = makeDeps();
    const attack = `<img src=x onerror="alert(1)">`;

    const response = await createAdminEmailHandler(deps)(makeRequest(attack));

    expect(response.status).toBe(200);
    const emailCall = vi.mocked(deps.sendEmail!).mock.calls[0][0];
    expect(emailCall.html).not.toContain("<img src=x");
    expect(emailCall.html).toContain("&lt;img");
    expect(deps.saveSentMessage).toHaveBeenCalledWith({
      name: "Sent by Mohammed Waleed",
      email: "recipient@example.com",
      message: `SUBJECT: Portfolio update\n\n${attack}`,
    });
    expect(deps.markMessageRead).toHaveBeenCalledWith(42);
  });

  it("returns 503 when email delivery is not configured", async () => {
    const deps = makeDeps({ sendEmail: undefined });

    const response = await createAdminEmailHandler(deps)(makeRequest("Hello"));

    expect(response.status).toBe(503);
    expect(deps.saveSentMessage).not.toHaveBeenCalled();
  });
});
