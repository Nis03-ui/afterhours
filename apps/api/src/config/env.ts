import "dotenv/config";
import { z } from "zod";

const postgresUrlSchema = z
  .string()
  .url()
  .refine((value) => ["postgres:", "postgresql:"].includes(new URL(value).protocol), {
    message: "Must be a PostgreSQL connection URL",
  });

const webOriginSchema = z
  .string()
  .url()
  .refine((value) => {
    const url = new URL(value);
    return (
      ["http:", "https:"].includes(url.protocol) &&
      url.pathname === "/" &&
      !url.search &&
      !url.hash &&
      !url.username &&
      !url.password &&
      !url.hostname.includes("*")
    );
  }, "Must be an HTTP origin without a path")
  .transform((value) => new URL(value).origin);

const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
    API_PORT: z.coerce.number().int().min(1).max(65_535).default(4000),
    DATABASE_URL: postgresUrlSchema,
    DIRECT_URL: postgresUrlSchema.optional(),
    WEB_ORIGIN: webOriginSchema.optional(),
    AUTH_RATE_LIMIT_SECRET: z.string().min(32).optional(),
    AUTH_RATE_LIMIT_WINDOW_SECONDS: z.coerce.number().int().min(60).max(86_400).default(900),
    AUTH_REGISTER_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(1_000).default(5),
    AUTH_LOGIN_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(1_000).default(10),
    EVALUATION_STORAGE_DIR: z.string().trim().min(1).optional(),
    IMPROVER_AI_ENDPOINT: z
      .string()
      .url()
      .refine((value) => ["http:", "https:"].includes(new URL(value).protocol))
      .optional(),
    IMPROVER_AI_MODEL: z.string().trim().min(1).max(160).optional(),
    IMPROVER_AI_API_KEY: z.string().min(1).optional(),
    IMPROVER_AI_TIMEOUT_MS: z.coerce.number().int().min(1_000).max(60_000).default(20_000),
  })
  .superRefine((values, context) => {
    if (values.NODE_ENV === "production" && !values.WEB_ORIGIN) {
      context.addIssue({
        code: "custom",
        path: ["WEB_ORIGIN"],
        message: "Required in production",
      });
    } else if (
      values.NODE_ENV === "production" &&
      values.WEB_ORIGIN &&
      !values.WEB_ORIGIN.startsWith("https://")
    ) {
      context.addIssue({
        code: "custom",
        path: ["WEB_ORIGIN"],
        message: "Must use HTTPS in production",
      });
    }

    if (values.NODE_ENV === "production" && !values.AUTH_RATE_LIMIT_SECRET) {
      context.addIssue({
        code: "custom",
        path: ["AUTH_RATE_LIMIT_SECRET"],
        message: "Required in production",
      });
    }
  });

const parsedEnv = envSchema.safeParse(process.env);

if (!parsedEnv.success) {
  const invalidFields = [
    ...new Set(
      parsedEnv.error.issues.map((issue) => issue.path.join(".") || "environment"),
    ),
  ];

  throw new Error(
    `Invalid environment configuration for: ${invalidFields.join(", ")}`,
  );
}

export const env = {
  ...parsedEnv.data,
  WEB_ORIGIN: parsedEnv.data.WEB_ORIGIN ?? "http://localhost:3000",
  EVALUATION_STORAGE_DIR:
    parsedEnv.data.EVALUATION_STORAGE_DIR ??
    "var/evaluation-sources",
  AUTH_RATE_LIMIT_SECRET:
    parsedEnv.data.AUTH_RATE_LIMIT_SECRET ?? parsedEnv.data.DATABASE_URL,
};
