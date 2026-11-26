import { describe, expect, it } from "vitest";
import { buildPublicListQuery } from "./queries";

describe("buildPublicListQuery", () => {
  it("filters hidden projects and parameterizes category", () => {
    const query = buildPublicListQuery("projects", { category: "Web" });

    expect(query.sql).toContain("visible = TRUE");
    expect(query.sql).toContain("category = ?");
    expect(query.values).toEqual(["Web"]);
  });

  it("filters unpublished blog posts", () => {
    const query = buildPublicListQuery("blog_posts");

    expect(query.sql).toContain("status = 'published'");
    expect(query.sql).toContain("ORDER BY published_at DESC");
  });

  it("filters unapproved testimonials", () => {
    const query = buildPublicListQuery("testimonials");

    expect(query.sql).toContain("approved = TRUE");
  });

  it("rejects unlisted tables", () => {
    expect(() =>
      buildPublicListQuery("contact_messages" as never),
    ).toThrowError(/Unknown table/i);
  });
});
