import { z } from "zod";
import type { DbClient, SqlValue } from "./db";
import {
  apiNotFound,
  apiSuccess,
  apiUnauthorized,
  routeError,
} from "./http";
import { boolParam, parsePositiveId, readJson, stringParam, validationResponse } from "./request-utils";
import {
  headerOf,
  insertRecord,
  parseJson,
  rowsOf,
  toBoolean,
  toDbValue,
  updateRecord,
  type DbRow,
} from "./sql-utils";

type FieldType = "string" | "nullableString" | "boolean" | "number" | "json" | "date";

type Field = {
  type: FieldType;
  required?: boolean;
  max?: number;
};

type ResourceConfig = {
  table: string;
  fields: Record<string, Field>;
  required: string[];
  order: string;
  publicFilter?: string;
  idOrSlug?: boolean;
};

export type ContentContext = {
  resource: string;
  id?: string;
  admin?: boolean;
  nested?: boolean;
  flat?: boolean;
  includeImages?: boolean;
  slugLookup?: boolean;
  single?: boolean;
  all?: boolean;
};

const nullable = (max = 191): Field => ({ type: "nullableString", max });
const requiredString = (max = 191): Field => ({ type: "string", required: true, max });
const booleanField = (): Field => ({ type: "boolean" });
const numberField = (): Field => ({ type: "number" });
const jsonField = (): Field => ({ type: "json" });
const dateField = (): Field => ({ type: "date" });

const resources: Record<string, ResourceConfig> = {
  hero: {
    table: "hero_sections",
    fields: {
      label: requiredString(),
      ghost_line: requiredString(),
      name_line: requiredString(),
      paragraph1: nullable(65535),
      paragraph2: nullable(65535),
      paragraph3: nullable(65535),
      cta_text: nullable(),
      visible: booleanField(),
      sort_order: numberField(),
    },
    required: ["label", "ghost_line", "name_line"],
    order: "sort_order ASC, id ASC",
    publicFilter: "visible = TRUE",
  },
  about: {
    table: "about_sections",
    fields: {
      label: requiredString(),
      heading_line1: requiredString(),
      heading_line2: requiredString(),
      heading_line3: requiredString(),
      bio: jsonField(),
      resume_url: nullable(2048),
      image_url: nullable(2048),
      visible: booleanField(),
    },
    required: ["label", "heading_line1", "heading_line2", "heading_line3"],
    order: "id ASC",
    publicFilter: "visible = TRUE",
  },
  "skill-categories": {
    table: "skill_categories",
    fields: {
      name: requiredString(),
      label: nullable(),
      sort_order: numberField(),
    },
    required: ["name"],
    order: "sort_order ASC, id ASC",
  },
  skills: {
    table: "skills",
    fields: {
      skill_category_id: { type: "number", required: true },
      name: requiredString(),
      icon: nullable(),
      sort_order: numberField(),
      visible: booleanField(),
    },
    required: ["skill_category_id", "name"],
    order: "sort_order ASC, id ASC",
    publicFilter: "visible = TRUE",
  },
  experiences: {
    table: "experiences",
    fields: {
      role: requiredString(),
      company: nullable(),
      location: nullable(),
      description: nullable(65535),
      start_date: nullable(32),
      end_date: nullable(32),
      is_current: booleanField(),
      sort_order: numberField(),
      visible: booleanField(),
    },
    required: ["role"],
    order: "sort_order ASC, id ASC",
    publicFilter: "visible = TRUE",
  },
  services: {
    table: "services",
    fields: {
      num: requiredString(8),
      label: requiredString(),
      title: requiredString(),
      description: nullable(65535),
      icon: nullable(64),
      href: nullable(2048),
      sort_order: numberField(),
      visible: booleanField(),
    },
    required: ["num", "label", "title"],
    order: "sort_order ASC, id ASC",
    publicFilter: "visible = TRUE",
  },
  testimonials: {
    table: "testimonials",
    fields: {
      author: requiredString(),
      role: nullable(),
      company: nullable(),
      content: { type: "string", required: true, max: 65535 },
      rating: numberField(),
      avatar: nullable(2048),
      approved: booleanField(),
      sort_order: numberField(),
    },
    required: ["author", "content"],
    order: "sort_order ASC, created_at DESC",
    publicFilter: "approved = TRUE",
  },
  blog: {
    table: "blog_posts",
    fields: {
      title: requiredString(255),
      slug: nullable(255),
      excerpt: nullable(65535),
      content: nullable(65535),
      cover_image: nullable(2048),
      status: nullable(16),
      published_at: dateField(),
      sort_order: numberField(),
    },
    required: ["title"],
    order: "published_at DESC, created_at DESC",
    publicFilter: "status = 'published'",
    idOrSlug: true,
  },
  "social-links": {
    table: "social_links",
    fields: {
      platform: requiredString(64),
      label: requiredString(),
      url: nullable(2048),
      visible: booleanField(),
      sort_order: numberField(),
    },
    required: ["platform", "label"],
    order: "sort_order ASC, id ASC",
    publicFilter: "visible = TRUE",
  },
  works: {
    table: "projects",
    fields: {
      title: requiredString(255),
      slug: nullable(255),
      description: nullable(65535),
      category: nullable(64),
      tech: nullable(512),
      image_url: nullable(2048),
      link: nullable(2048),
      github_url: nullable(2048),
      demo_url: nullable(2048),
      client: nullable(),
      month: nullable(32),
      year: nullable(8),
      services: nullable(512),
      review: nullable(65535),
      logo_full_view_url: nullable(2048),
      desktop_view_url: nullable(2048),
      phone_view_url: nullable(2048),
      mobile_image_url: nullable(2048),
      gallery: jsonField(),
      project_date: dateField(),
      featured: booleanField(),
      visible: booleanField(),
      sort_order: numberField(),
    },
    required: ["title"],
    order: "sort_order ASC, created_at DESC",
    publicFilter: "visible = TRUE",
    idOrSlug: true,
  },
};

const resourceAliases: Record<string, string> = {
  projects: "works",
  reviews: "testimonials",
  "skills-flat": "skills",
};

function configFor(name: string): ResourceConfig | null {
  const key = resourceAliases[name] ?? name;
  return resources[key] ?? null;
}

function resolveKey(name: string): string {
  return resourceAliases[name] ?? name;
}

function fieldSchema(field: Field, required: boolean) {
  let schema: z.ZodTypeAny;

  if (field.type === "boolean") {
    schema = z.union([z.boolean(), z.coerce.number().int().min(0).max(1)]);
  } else if (field.type === "number") {
    schema = z.coerce.number().int();
  } else if (field.type === "json") {
    schema = z.array(z.string());
  } else if (field.type === "date") {
    schema = z.string().min(1);
  } else {
    schema = z.string().trim();
    if (field.max) schema = (schema as z.ZodString).max(field.max);
  }

  if (field.type !== "string" || required) {
    schema = required || field.required ? schema : schema.nullable().optional();
  } else {
    schema = schema.nullable().optional();
  }

  return required ? schema : schema.optional();
}

function schemaFor(config: ResourceConfig, creating: boolean) {
  const shape: Record<string, z.ZodTypeAny> = {};
  for (const [key, field] of Object.entries(config.fields)) {
    shape[key] = fieldSchema(field, creating && config.required.includes(key));
  }
  return z.object(shape);
}

function normalizeDate(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string" && value) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? value : date.toISOString();
  }
  return value;
}

function serialize(row: DbRow, key: string): DbRow {
  const config = configFor(key);
  const result: DbRow = { ...row };

  if (config) {
    for (const [field, definition] of Object.entries(config.fields)) {
      if (!(field in result)) continue;
      const value = result[field];
      if (definition.type === "boolean") result[field] = toBoolean(value);
      else if (definition.type === "json") result[field] = parseJson(value) ?? [];
      else if (definition.type === "date") result[field] = normalizeDate(value);
    }
  }

  for (const field of ["created_at", "updated_at"]) {
    if (field in result) result[field] = normalizeDate(result[field]);
  }

  if (key === "testimonials" && result.id !== undefined) {
    result._id = String(result.id);
    result.createdAt = result.created_at ?? null;
  }

  return result;
}

function slugify(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 240);
}

function valuesFor(config: ResourceConfig, data: Record<string, unknown>) {
  const values: Record<string, SqlValue> = {};
  for (const [key, field] of Object.entries(config.fields)) {
    if (!(key in data)) continue;
    values[key] = toDbValue(data[key], field.type as "string" | "number" | "boolean" | "json" | "date");
  }
  return values;
}

async function fetchImages(db: DbClient, projectId: number): Promise<DbRow[]> {
  const [result] = await db.execute<DbRow[]>(
    "SELECT id, project_id, url, type, sort_order FROM project_images WHERE project_id = ? ORDER BY sort_order ASC, id ASC",
    [projectId],
  );
  return rowsOf(result);
}

async function syncImages(
  db: DbClient,
  projectId: number,
  images: unknown,
  galleryProvided: boolean,
): Promise<void> {
  if (!Array.isArray(images)) return;

  const imageSchema = z.array(
    z.object({
      url: z.string().min(1),
      type: z.enum(["cover", "gallery", "desktop", "mobile", "logo"]),
      sort_order: z.coerce.number().int().optional(),
    }),
  );
  const parsed = imageSchema.parse(images).slice(0, 30);

  await db.execute("DELETE FROM project_images WHERE project_id = ?", [projectId]);
  for (const [index, image] of parsed.entries()) {
    await insertRecord(
      (sql, values) => db.execute(sql, values),
      "project_images",
      {
        project_id: projectId,
        url: image.url,
        type: image.type,
        sort_order: image.sort_order ?? index,
      },
    );
  }

  if (!galleryProvided) {
    const gallery = parsed
      .filter((image) => image.type === "gallery")
      .map((image) => image.url);
    await db.execute("UPDATE projects SET gallery = ? WHERE id = ?", [
      JSON.stringify(gallery),
      projectId,
    ]);
  }
}

export function createContentHandler(db: DbClient) {
  return async function contentHandler(
    request: Request,
    context: ContentContext,
  ): Promise<Response> {
    try {
      const key = resolveKey(context.resource);
      const config = configFor(context.resource);
      if (!config) return apiNotFound("Unknown content resource");

      const method = request.method.toUpperCase();
      const isMutation = method !== "GET" && method !== "HEAD";
      if (isMutation && !context.admin) return apiUnauthorized();

      if (method === "GET") {
        const id = context.id;
        const wantsAll = context.admin && (context.all || boolParam(request, "all"));

        if (!id && key === "skills" && context.nested) {
          const [categoriesResult] = await db.execute<DbRow[]>(
            wantsAll
              ? "SELECT * FROM skill_categories ORDER BY sort_order ASC, id ASC"
              : "SELECT * FROM skill_categories WHERE EXISTS (SELECT 1 FROM skills WHERE skills.skill_category_id = skill_categories.id AND skills.visible = TRUE) ORDER BY sort_order ASC, id ASC",
          );
          const categories = rowsOf(categoriesResult);
          const [skillsResult] = await db.execute<DbRow[]>(
            wantsAll
              ? "SELECT * FROM skills ORDER BY sort_order ASC, id ASC"
              : "SELECT * FROM skills WHERE visible = TRUE ORDER BY sort_order ASC, id ASC",
          );
          const skills = rowsOf(skillsResult);
          const data = categories.map((category) => ({
            ...serialize(category, "skill-categories"),
            skills: skills
              .filter((skill) => Number(skill.skill_category_id) === Number(category.id))
              .map((skill) => serialize(skill, "skills")),
          }));
          return apiSuccess(data);
        }

        if (!id) {
          const conditions: string[] = [];
          const values: SqlValue[] = [];
          if (!wantsAll && config.publicFilter) conditions.push(config.publicFilter);

          if (key === "works") {
            const category = stringParam(request, "category");
            if (category && category !== "All") {
              conditions.push("category = ?");
              values.push(category);
            }
          }

          const where = conditions.length ? ` WHERE ${conditions.join(" AND ")}` : "";
          const [result] = await db.execute<DbRow[]>(
            `SELECT * FROM ${config.table}${where} ORDER BY ${config.order}`,
            values,
          );
          let data = rowsOf(result).map((row) => serialize(row, key));

          if (context.single) {
            return apiSuccess(data[0] ?? null);
          }

          if (key === "works" && context.includeImages) {
            data = await Promise.all(
              data.map(async (row) => ({
                ...row,
                images: row.id ? await fetchImages(db, Number(row.id)) : [],
              })),
            );
          }

          return apiSuccess(data);
        }

        const conditions: string[] = [];
        const values: SqlValue[] = [];
        if (config.idOrSlug) {
          conditions.push("(id = ? OR slug = ?)");
          values.push(parsePositiveId(id) ?? 0, id);
        } else {
          conditions.push("id = ?");
          values.push(parsePositiveId(id) ?? 0);
        }
        if (!wantsAll && config.publicFilter) conditions.push(config.publicFilter);

        const [result] = await db.execute<DbRow[]>(
          `SELECT * FROM ${config.table} WHERE ${conditions.join(" AND ")} LIMIT 1`,
          values,
        );
        const row = rowsOf(result)[0];
        if (!row) return apiNotFound();

        let data = serialize(row, key);
        if (key === "works" && context.includeImages && row.id) {
          data = { ...data, images: await fetchImages(db, Number(row.id)) };
        }

        return apiSuccess(data);
      }

      if (method === "DELETE") {
        const id = parsePositiveId(context.id);
        if (!id) return apiNotFound();
        const [result] = await db.execute(
          `DELETE FROM ${config.table} WHERE id = ?`,
          [id],
        );
        if (headerOf(result)?.affectedRows === 0) return apiNotFound();
        return apiSuccess({ success: true });
      }

      const parsedBody = await readJson(request);
      if (!parsedBody.ok) return parsedBody.response;
      if (!parsedBody.data || typeof parsedBody.data !== "object" || Array.isArray(parsedBody.data)) {
        return validationResponse(z.object({ body: z.literal("object") }).safeParse({ body: "array" }).error!);
      }

      const creating = method === "POST";
      const schema = creating ? schemaFor(config, true) : schemaFor(config, false);
      const parsed = schema.safeParse(parsedBody.data);
      if (!parsed.success) return validationResponse(parsed.error);

      const data = parsed.data as Record<string, unknown>;
      const values = valuesFor(config, data);

      if (creating) {
        if ((key === "works" || key === "blog") && (!data.slug || data.slug === "")) {
          const base = slugify(String(data.title ?? "")) || "item";
          if (context.slugLookup) {
            const [existing] = await db.execute<DbRow[]>(
              `SELECT id FROM ${config.table} WHERE slug = ? LIMIT 1`,
              [base],
            );
            values.slug = rowsOf(existing).length
              ? `${base}-${Math.random().toString(36).slice(2, 7)}`
              : base;
          } else {
            values.slug = base;
          }
        }

        const [result] = await insertRecord(
          (sql, insertValues) => db.execute(sql, insertValues),
          config.table,
          values,
        );
        const id = Number(headerOf(result)?.insertId ?? 0);

        if (key === "works" && "images" in data) {
          try {
            await syncImages(db, id, data.images, "gallery" in data);
          } catch (error) {
            if (error instanceof z.ZodError) return validationResponse(error);
            throw error;
          }
        }

        const created = serialize({ id, ...Object.fromEntries(Object.entries(values).map(([field, value]) => [field, parseJson(value)])) } as DbRow, key);
        return apiSuccess(created, 201);
      }

      const id = parsePositiveId(context.id);
      if (!id) return apiNotFound();
      if (!Object.keys(values).length) return apiSuccess({ success: true });

      const [result] = await updateRecord(
        (sql, updateValues) => db.execute(sql, updateValues),
        config.table,
        values,
        "id = ?",
        [id],
      );
      if (headerOf(result)?.affectedRows === 0) return apiNotFound();

      if (key === "works" && "images" in data) {
        try {
          await syncImages(db, id, data.images, "gallery" in data);
        } catch (error) {
          if (error instanceof z.ZodError) return validationResponse(error);
          throw error;
        }
      }

      const [rows] = await db.execute<DbRow[]>(
        `SELECT * FROM ${config.table} WHERE id = ? LIMIT 1`,
        [id],
      );
      const row = rowsOf(rows)[0];
      return apiSuccess(row ? serialize(row, key) : { success: true });
    } catch (error) {
      if (error instanceof z.ZodError) return validationResponse(error);
      return routeError(error);
    }
  };
}
