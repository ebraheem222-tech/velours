import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { Client } from "pg";
import { loadEnv } from "../config/env";
import { repoRoot } from "../lib/root";
import { s3Storage } from "../lib/storage";

/**
 * Fills the database and the picture storage of a demo that runs in the cloud, from this computer
 * (docs/DEPLOY.md, "A demo link"): the tables, the demo catalogue with its pictures (encoding them
 * takes a few minutes and a fast processor, which free hosting does not have), the owner's account,
 * and a timer in the database that keeps the free API awake. Settings come from .env.deploy in the
 * repository folder. Its values are checked and used, never printed.
 *
 *   npm run cloud:setup              everything
 *   npm run cloud:setup -- --check   only the settings and the connections
 */
const ROOT = repoRoot(import.meta.url);
const FILE = resolve(ROOT, ".env.deploy");
const NEEDED = ["DATABASE_URL", "S3_ENDPOINT", "S3_REGION", "S3_BUCKET", "S3_PRIVATE_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY", "SEED_OWNER_EMAIL", "SEED_OWNER_PASSWORD"] as const;
const checkOnly = process.argv.includes("--check");

/** Ends with a message: `later` for something to fill in first, which is not a failure. */
function stop(message: string, later = false): never {
  console.error(`\n  ${message}\n`);
  process.exit(later ? 0 : 1);
}

if (!existsSync(FILE)) {
  copyFileSync(resolve(ROOT, ".env.deploy.example"), FILE);
  stop("Made .env.deploy in the project folder. Fill it in (the comments say where each value is), then run this again.", true);
}
process.loadEnvFile(FILE);
const placeholders = NEEDED.filter((k) => !process.env[k] || /PROJECT|PASSWORD@|YOUR-PASSWORD/.test(process.env[k] ?? ""));
if (placeholders.length) stop(`.env.deploy still needs: ${placeholders.join(", ")}`, true);
if ((process.env.SEED_OWNER_PASSWORD ?? "").length < 10) stop("SEED_OWNER_PASSWORD: at least 10 characters");

/** Settings for the store's own scripts: development rules (they allow this computer), cloud data. */
const env: NodeJS.ProcessEnv = { ...process.env, NODE_ENV: "development", STORAGE_DRIVER: "s3" };

async function database<T>(work: (db: Client) => Promise<T>): Promise<T> {
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  try {
    await db.connect();
    return await work(db);
  } catch (err) {
    const e = err as { code?: string; message?: string };
    if (/certificate|self.signed/i.test(e.message ?? ""))
      stop("The database answered, but this computer does not know who signed its certificate. Add ?sslmode=no-verify to the end of DATABASE_URL (still encrypted), or use the certificate from Supabase > Settings > Database.");
    if (e.code === "28P01" || /password/i.test(e.message ?? "")) stop("The database refused the password in DATABASE_URL.");
    stop(`The database could not be reached (${e.code ?? "error"}). Use the Session pooler address (port 5432) from Supabase > Connect.`);
  } finally {
    await db.end().catch(() => undefined);
  }
}

console.log("  database …");
const version = await database(async (db) => (await db.query<{ v: string }>("select current_setting('server_version') as v")).rows[0]!.v);
console.log(`  database: connected (PostgreSQL ${version})`);

console.log("  picture storage …");
const storage = s3Storage(loadEnv(env));
for (const isPrivate of [false, true]) {
  const bucket = isPrivate ? process.env.S3_PRIVATE_BUCKET : process.env.S3_BUCKET;
  try {
    const key = "setup-check.txt";
    await storage.put(key, Buffer.from("velours"), "text/plain", isPrivate);
    if ((await storage.get(key, isPrivate))?.toString() !== "velours") throw new Error("read back differently");
    await storage.remove(key, isPrivate);
    console.log(`  picture storage: "${bucket}" works`);
  } catch (err) {
    stop(`The bucket "${bucket}" did not accept a test file (${(err as Error).message}). Check that it exists, and the S3 endpoint, region and keys.`);
  }
}
if (checkOnly) {
  console.log("\n  Everything is reachable.\n");
  process.exit(0);
}

const run = (what: string, args: string[]) => {
  console.log(`\n  ${what} …`);
  const r = spawnSync("npm", args, { cwd: ROOT, env, stdio: "inherit", shell: process.platform === "win32" });
  if (r.status !== 0) stop(`${what}: stopped (see above)`);
};
run("Tables", ["run", "db:migrate:deploy", "--workspace", "@velours/api"]);
run("Demo catalogue, pictures and the owner (a few minutes)", ["run", "db:seed", "--workspace", "@velours/api", "--", "--if-new"]);

const api = process.env.API_URL?.trim().replace(/\/$/, "");
if (api) {
  if (!/^https:\/\/[^\s'"]+$/.test(api)) stop("API_URL must be an https:// address");
  await database(async (db) => {
    try {
      await db.query("create extension if not exists pg_cron");
      await db.query("create extension if not exists pg_net with schema extensions");
      await db.query("select cron.unschedule(jobid) from cron.job where jobname = 'velours-keep-awake'");
      await db.query("select cron.schedule('velours-keep-awake', '*/10 * * * *', $1)", [
        `select net.http_get(url := '${api}/api/health', timeout_milliseconds := 90000);`,
      ]);
      console.log("\n  Keep-awake timer: the database visits the API every ten minutes.");
    } catch (err) {
      console.log(`\n  Keep-awake timer not set (${(err as Error).message}). The free API will sleep after 15 minutes without visitors, and the next visit waits about a minute.`);
    }
  });
} else console.log("\n  API_URL is empty: no keep-awake timer. Add it and run this again once the API is on Render.");
console.log("\n  Done.\n");
process.exit(0);
