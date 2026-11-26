import { describe, expect, it } from "vitest";
import { renderAdminEmail, renderContactEmail } from "./email-template";

const attack = `<script>alert("x")</script>&`;

describe("email templates", () => {
  it("escapes contact fields in generated HTML", () => {
    const html = renderContactEmail({
      name: attack,
      email: "sender@example.com",
      message: attack,
    });

    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("&quot;");
    expect(html).toContain("&amp;");
  });

  it("escapes admin message content in generated HTML", () => {
    const html = renderAdminEmail(attack);

    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("&quot;");
    expect(html).toContain("&amp;");
  });
});
