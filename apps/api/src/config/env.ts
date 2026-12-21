import { z } from "zod";

/**
 * Every setting the API reads from the environment, checked once at start-up. In production a
 * missing or weak secret stops the server instead of running insecurely.
 */
const bool = z
  .enum(["true", "false", "1", "0", ""])
  .optional()
  .transform((v) => v === "true" || v === "1");

const schema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().default(4050),
    DATABASE_URL: z.string().default("postgresql://postgres:postgres@127.0.0.1:5450/postgres?sslmode=disable"),
    DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
    REDIS_URL: z.string().optional(),
    PUBLIC_WEB_URL: z.string().url().default("http://localhost:3050"),
    API_PUBLIC_URL: z.string().url().default("http://localhost:4050"),
    /** The admin app itself. On this computer it is also opened at its own port, e.g. http://localhost:3060/admin. */
    ADMIN_INTERNAL_URL: z.string().url().default("http://localhost:3060"),
    APP_SECRET: z.string().optional(),
    COOKIE_SECURE: z.string().optional(),
    TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(0),
    /**
     * The host shows the API its own address instead of the visitor's, so many visitors look like one:
     * the shield notes attacks but shuts no address out (it would be everybody), and the general
     * request limit has room for all of them. Sign-in limits and account lockouts stay as they are.
     */
    VISITORS_SHARE_ADDRESS: bool,
    LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),

    /** "database" keeps files in PostgreSQL: for a small demo on a host without a disk (src/vercel.ts). */
    STORAGE_DRIVER: z.enum(["local", "s3", "database"]).default("local"),
    LOCAL_STORAGE_DIR: z.string().default("../../.data/uploads"),
    S3_ENDPOINT: z.string().optional(),
    S3_REGION: z.string().default("auto"),
    S3_BUCKET: z.string().optional(),
    S3_PRIVATE_BUCKET: z.string().optional(),
    S3_ACCESS_KEY_ID: z.string().optional(),
    S3_SECRET_ACCESS_KEY: z.string().optional(),
    /** Public (CDN) address of the public bucket, e.g. https://cdn.example.com */
    MEDIA_PUBLIC_URL: z.string().optional(),

    SMTP_URL: z.string().optional(),
    MAIL_FROM: z.string().default("Velours <orders@example.com>"),
    TWILIO_ACCOUNT_SID: z.string().optional(),
    TWILIO_AUTH_TOKEN: z.string().optional(),
    TWILIO_FROM: z.string().optional(),

    PAYMENT_PROVIDERS: z.string().default("sandbox"),
    ALLOW_SANDBOX_PAYMENTS: bool,
    /**
     * A public demo, for showing the store to somebody by link (docs/DEPLOY.md, "A demo link"): the
     * test payment page works although NODE_ENV is production, the "demo store" notice cannot be
     * switched off, and search engines are asked not to list the site. Refused together with the keys
     * of a real payment provider, so a demo can never take real money, nor a real store fake money.
     */
    DEMO_SITE: bool,
    STRIPE_SECRET_KEY: z.string().optional(),
    STRIPE_WEBHOOK_SECRET: z.string().optional(),
    PAYPLUS_API_KEY: z.string().optional(),
    PAYPLUS_SECRET_KEY: z.string().optional(),
    PAYPLUS_PAGE_UID: z.string().optional(),
    PAYPLUS_ENV: z.enum(["sandbox", "production"]).default("sandbox"),

    /** Run the background worker inside the API process (default) or only in a separate worker. */
    RUN_WORKER: z.string().optional(),
  })
  .transform((v) => ({
    ...v,
    isProduction: v.NODE_ENV === "production",
    isTest: v.NODE_ENV === "test",
    cookieSecure: v.COOKIE_SECURE ? v.COOKIE_SECURE === "true" : v.NODE_ENV === "production",
    paymentProviders: v.PAYMENT_PROVIDERS.split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    runWorker: v.RUN_WORKER ? v.RUN_WORKER === "true" : true,
  }));

export type Env = z.infer<typeof schema>;

const DEV_SECRET = "velours-development-secret-do-not-use-in-production-0001";

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env & { appSecret: string } {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  ${i.path.join(".")}: ${i.message}`).join("\n");
    throw new Error(`Invalid environment:\n${lines}`);
  }
  const env = parsed.data;
  const problems: string[] = [];
  if (env.isProduction) {
    if (!env.APP_SECRET || env.APP_SECRET.length < 32) problems.push("APP_SECRET must be at least 32 random characters");
    if (env.DATABASE_URL.includes("127.0.0.1:5450")) problems.push("DATABASE_URL points at the local development database");
    if (env.paymentProviders.includes("sandbox") && !env.DEMO_SITE) problems.push("the sandbox payment provider cannot run in production");
    if (env.DEMO_SITE && (env.STRIPE_SECRET_KEY || env.PAYPLUS_API_KEY || env.PAYPLUS_SECRET_KEY)) {
      problems.push("DEMO_SITE shows the store with test payments: remove the real payment keys, or turn DEMO_SITE off");
    }
    if (env.STORAGE_DRIVER === "s3" && (!env.S3_BUCKET || !env.S3_ACCESS_KEY_ID || !env.S3_SECRET_ACCESS_KEY)) {
      problems.push("S3 storage needs S3_BUCKET, S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY");
    }
  }
  if (problems.length > 0) throw new Error(`Unsafe production settings:\n  ${problems.join("\n  ")}`);
  return { ...env, appSecret: env.APP_SECRET || DEV_SECRET };
}

export type AppEnv = ReturnType<typeof loadEnv>;
