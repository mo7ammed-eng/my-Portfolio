import { describe, expect, it, vi } from "vitest";
import { createContactHandler } from "./contact-handler";

type Deps = Parameters<typeof createContactHandler>[0];

function makeDeps(overrides: Partial<Deps> = {}): Deps {
  return {
    adminEmail: "admin@example.com",
    saveContact: vi.fn().mockResolvedValue({ ok: true, status: 201, data: { id: 1 } }),
    sendEmail: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

function makeRequest(body: unknown) {
  return new Request("https://mohammedwaleed.dev/api/contact", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-forwarded-for": "203.0.113.9, 10.0.0.1",
      "user-agent": "test-agent",
    },
    body: JSON.stringify(body),
  });
}

describe("createContactHandler", () => {
  it("rejects malformed contact submissions before saving", async () => {
    const deps = makeDeps();

    const response = await createContactHandler(deps)(makeRequest({
      name: "A",
      email: "not-an-email",
      message: "Hello",
    }));

    expect(response.status).toBe(400);
    expect(deps.saveContact).not.toHaveBeenCalled();
    expect(deps.sendEmail).not.toHaveBeenCalled();
  });

  it("stores the submission and sends escaped email HTML", async () => {
    const deps = makeDeps();
    const attack = `<script>alert("x")</script>`;

    const response = await createContactHandler(deps)(makeRequest({
      name: attack,
      email: "sender@example.com",
      message: attack,
    }));

    expect(response.status).toBe(201);
    expect(deps.saveContact).toHaveBeenCalledWith(
      { name: attack, email: "sender@example.com", message: attack },
      { ip: "203.0.113.9", userAgent: "test-agent" },
    );
    expect(deps.sendEmail).toHaveBeenCalledWith(expect.objectContaining({
      to: "admin@example.com",
      replyTo: "sender@example.com",
    }));
    const emailCall = vi.mocked(deps.sendEmail!).mock.calls[0][0];
    expect(emailCall.html).not.toContain("<script>");
    expect(emailCall.html).toContain("&lt;script&gt;");
  });

  it("returns 503 when the submission store is unavailable", async () => {
    const deps = makeDeps({
      saveContact: vi.fn().mockResolvedValue({ ok: false, status: 0, data: null }),
    });

    const response = await createContactHandler(deps)(makeRequest({
      name: "A",
      email: "a@example.com",
      message: "Hello",
    }));

    expect(response.status).toBe(503);
    expect(deps.sendEmail).not.toHaveBeenCalled();
  });
});
