type TableConfig = {
  filter: string;
  order: string;
  allowedFilters: readonly string[];
};

const publicTables = {
  hero_sections: {
    filter: "visible = TRUE",
    order: "sort_order ASC, id ASC",
    allowedFilters: [],
  },
  about_sections: {
    filter: "visible = TRUE",
    order: "id DESC",
    allowedFilters: [],
  },
  skill_categories: {
    filter: "1 = 1",
    order: "sort_order ASC, id ASC",
    allowedFilters: [],
  },
  skills: {
    filter: "visible = TRUE",
    order: "sort_order ASC, id ASC",
    allowedFilters: [],
  },
  experiences: {
    filter: "visible = TRUE",
    order: "sort_order ASC, id DESC",
    allowedFilters: [],
  },
  services: {
    filter: "visible = TRUE",
    order: "sort_order ASC, id ASC",
    allowedFilters: [],
  },
  social_links: {
    filter: "visible = TRUE",
    order: "sort_order ASC, id ASC",
    allowedFilters: [],
  },
  projects: {
    filter: "visible = TRUE",
    order: "sort_order ASC, created_at DESC",
    allowedFilters: ["category"],
  },
  blog_posts: {
    filter: "status = 'published'",
    order: "published_at DESC, created_at DESC",
    allowedFilters: [],
  },
  testimonials: {
    filter: "approved = TRUE",
    order: "sort_order ASC, created_at DESC",
    allowedFilters: [],
  },
} satisfies Record<string, TableConfig>;

export type PublicTable = keyof typeof publicTables;

export type QueryResult = {
  sql: string;
  values: string[];
};

export function buildPublicListQuery(
  table: PublicTable,
  options: { category?: string } = {},
): QueryResult {
  const config: TableConfig | undefined = publicTables[table];

  if (!config) {
    throw new Error(`Unknown table: ${String(table)}`);
  }

  const clauses = [config.filter];
  const values: string[] = [];

  if (
    options.category !== undefined &&
    config.allowedFilters.includes("category")
  ) {
    clauses.push("category = ?");
    values.push(options.category);
  }

  return {
    sql: `SELECT * FROM ${table} WHERE ${clauses.join(" AND ")} ORDER BY ${config.order}`,
    values,
  };
}
