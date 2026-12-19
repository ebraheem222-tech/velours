import { defineConfig } from "prisma/config";

// The API reads its settings from the repository's .env.local (see scripts/run.mjs). Prisma's CLI
// does not load env files by itself, so the npm scripts pass them with --env-file-if-exists.
try {
  process.loadEnvFile?.("../../.env.local");
} catch {
  // No .env.local: rely on the real environment (Docker, CI, the host).
}

const localUrl = "postgresql://postgres:postgres@127.0.0.1:5450/postgres?sslmode=disable";
const localShadow = "postgresql://postgres:postgres@127.0.0.1:5451/postgres?sslmode=disable";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: {
    // Migrations use the owner login when one is given (DATABASE_MIGRATION_URL); the app uses DATABASE_URL.
    url: process.env.DATABASE_MIGRATION_URL || process.env.DATABASE_URL || localUrl,
    shadowDatabaseUrl: process.env.SHADOW_DATABASE_URL || (process.env.DATABASE_URL ? undefined : localShadow),
  },
});
