import { z } from "zod";

const serverEnvSchema = z.object({
  JWT_SECRET: z.string().min(32, "JWT_SECRET must be at least 32 characters"),
  DATABASE_URL: z
    .string()
    .url("DATABASE_URL must be a valid URL")
    .refine(
      (value) => value.startsWith("mysql://") || value.startsWith("mysql2://"),
      "DATABASE_URL must use MySQL",
    ),
  ADMIN_EMAIL: z.string().email("ADMIN_EMAIL must be a valid email address"),
  NEXT_PUBLIC_SITE_URL: z
    .string()
    .url("NEXT_PUBLIC_SITE_URL must be a valid URL")
    .default("https://mohammedwaleed.dev"),
  RESEND_API_KEY: z.string().optional(),
  COMING_SOON_PASSWORD: z.string().optional(),
  GITHUB_TOKEN: z.string().optional(),
});

export type ServerEnv = {
  jwtSecret: string;
  databaseUrl: string;
  adminEmail: string;
  siteUrl: string;
  resendApiKey?: string;
  comingSoonPassword?: string;
  githubToken?: string;
};

export function parseServerEnv(
  source: Record<string, string | undefined>,
): ServerEnv {
  const parsed = serverEnvSchema.safeParse(source);

  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid server environment: ${issues}`);
  }

  return {
    jwtSecret: parsed.data.JWT_SECRET,
    databaseUrl: parsed.data.DATABASE_URL,
    adminEmail: parsed.data.ADMIN_EMAIL.toLowerCase(),
    siteUrl: parsed.data.NEXT_PUBLIC_SITE_URL.replace(/\/+$/, ""),
    resendApiKey: parsed.data.RESEND_API_KEY,
    comingSoonPassword: parsed.data.COMING_SOON_PASSWORD,
    githubToken: parsed.data.GITHUB_TOKEN,
  };
}
