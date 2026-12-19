// Runs once before the API tests: an empty in-memory PostgreSQL (PGlite) on its own port, the real
// migrations, and the real seed with a throwaway owner password. Nothing touches the development
// database, its uploads or .data/owner-login.txt.
//
// TEST_DATABASE_URL instead points the tests at a real PostgreSQL server (CI does this). That
// database is emptied first, so its name must contain "test": a real store database is refused.
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import type { TestProject } from "vitest/node";
// @ts-expect-error plain JavaScript module shared with the dev scripts
import { startLocalDatabase } from "../../../scripts/local-db.mjs";

const PORT = Number(process.env.TEST_DATABASE_PORT || 5470);
const apiDir = fileURLToPath(new URL("..", import.meta.url));

function run(cmd: string, args: string[], env: NodeJS.ProcessEnv): Promise<void> {
  return new Promise((resolve, reject) => {
    // Not spawnSync: the test database lives in this process and must keep answering.
    const child = spawn(cmd, args, { cwd: apiDir, env, shell: process.platform === "win32", stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} ${args.join(" ")} failed:\n${out}`))));
  });
}

/** Empties a real PostgreSQL test database so the migrations and seed start from nothing. */
async function emptyRealDatabase(url: string) {
  const name = decodeURIComponent(new URL(url).pathname.slice(1));
  if (!/test/i.test(name)) throw new Error(`TEST_DATABASE_URL must name a database whose name contains "test" (got "${name}"): it is emptied before the tests.`);
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await client.query("DROP SCHEMA IF EXISTS public CASCADE");
    await client.query("CREATE SCHEMA public");
  } finally {
    await client.end();
  }
}

export default async function setup(project: TestProject) {
  const storageDir = mkdtempSync(join(tmpdir(), "velours-test-"));
  const realUrl = process.env.TEST_DATABASE_URL;
  if (realUrl) await emptyRealDatabase(realUrl);
  const db = realUrl ? { stop: async () => {} } : await startLocalDatabase({ dir: "memory", mainPort: PORT, shadow: false, quiet: true });
  const databaseUrl = realUrl ?? `postgresql://postgres:postgres@127.0.0.1:${PORT}/postgres?sslmode=disable`;
  const ownerPassword = randomBytes(12).toString("base64url");
  const env = {
    ...process.env,
    NODE_ENV: "test",
    DATABASE_URL: databaseUrl,
    LOCAL_STORAGE_DIR: storageDir,
    SEED_OWNER_EMAIL: "owner@velours.test",
    SEED_OWNER_PASSWORD: ownerPassword,
    LOG_LEVEL: "silent",
  };
  try {
    await run("npx", ["prisma", "migrate", "deploy"], env);
    await run("npx", ["tsx", "src/scripts/seed.ts", "--no-pictures"], env);
  } catch (err) {
    await db.stop();
    rmSync(storageDir, { recursive: true, force: true });
    throw err;
  }
  project.provide("databaseUrl", databaseUrl);
  project.provide("storageDir", storageDir);
  project.provide("ownerPassword", ownerPassword);
  project.provide("realPostgres", Boolean(realUrl));
  return async () => {
    await db.stop();
    rmSync(storageDir, { recursive: true, force: true });
  };
}

declare module "vitest" {
  export interface ProvidedContext {
    databaseUrl: string;
    storageDir: string;
    ownerPassword: string;
    /** True against a real PostgreSQL server; false against the in-memory PGlite. */
    realPostgres: boolean;
  }
}
