// Builds the API for Vercel (docs/DEPLOY.md, "A demo link"): one function in .vercel/output, in the form
// Vercel publishes as it is (its Build Output API). On Vercel's production build it also prepares the
// database: the tables, and once the demo catalogue with its pictures and the owner's account.
//
//   node build-vercel.mjs            on Vercel
//   node build-vercel.mjs --pack     only the function, for trying it here
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../..");
const out = join(here, ".vercel/output");
const func = join(out, "functions/index.func");
const steps = (cmd, args, env = process.env) => {
  const r = spawnSync(cmd, args, { cwd: here, env, stdio: "inherit", shell: process.platform === "win32" });
  if (r.status !== 0) process.exit(r.status || 1);
};

steps("node", ["build.mjs"]);

// The bundle's installed packages, found by the same tracer Next.js uses, laid out as in the repository.
const { nodeFileTrace } = createRequire(join(root, "apps/web/package.json"))("next/dist/compiled/@vercel/nft");
const entry = join(here, "dist/vercel.js");
const { fileList } = await nodeFileTrace([entry], { base: root });
const files = new Set([...fileList].map((f) => f.replaceAll("\\", "/")));
files.add("apps/api/package.json"); // says that the bundle is an ES module
// sharp's own library is loaded by the system, out of the tracer's sight.
const img = join(root, "node_modules/@img");
for (const d of existsSync(img) ? readdirSync(img) : []) files.add(`node_modules/@img/${d}`);

rmSync(out, { recursive: true, force: true });
for (const f of files) {
  const from = realpathSync(join(root, f));
  const to = join(func, relative(root, join(root, f)));
  mkdirSync(dirname(to), { recursive: true });
  cpSync(from, to, { recursive: true });
}
writeFileSync(
  join(func, ".vc-config.json"),
  JSON.stringify({ runtime: "nodejs22.x", handler: "apps/api/dist/vercel.js", launcherType: "Nodejs", shouldAddHelpers: false, supportsResponseStreaming: true, maxDuration: 60, regions: ["fra1"] }, null, 2),
);
writeFileSync(join(out, "config.json"), JSON.stringify({ version: 3, routes: [{ src: "/.*", dest: "/index" }] }, null, 2));
process.stdout.write(`  function packed: ${files.size} files\n`);

if (process.argv.includes("--pack") || process.env.VERCEL_ENV !== "production") process.exit(0);

const missing = ["DATABASE_URL", "PUBLIC_WEB_URL"].filter((k) => !process.env[k]);
if (missing.length) {
  console.error(`  Set ${missing.join(" and ")} in the project's Environment Variables, then redeploy.`);
  process.exit(1);
}
// Migrations hold a lock for their whole session, which Neon's pooled address ("-pooler") does not keep.
const direct = process.env.DATABASE_URL.replace(/(@[^/]*?)-pooler\./, "$1.");
steps("npx", ["prisma", "migrate", "deploy"], { ...process.env, DATABASE_MIGRATION_URL: direct });

const db = new pg.Client({ connectionString: direct });
await db.connect();
const ready = async () => Boolean((await db.query(`select to_regclass('"DemoReady"') is not null as yes`)).rows[0].yes);
if (await ready()) process.stdout.write("  demo catalogue: already there\n");
else {
  const staff = Number((await db.query('select count(*) as n from "User" where "kind" = \'STAFF\'')).rows[0].n);
  if (staff === 0 && (!process.env.SEED_OWNER_EMAIL || !process.env.SEED_OWNER_PASSWORD)) {
    console.error("  Set SEED_OWNER_EMAIL and SEED_OWNER_PASSWORD (the admin's first sign-in), then redeploy.");
    process.exit(1);
  }
  // Can be stopped and started again: what is already there is left as it is.
  steps("node", ["dist/seed.js"], { ...process.env, DATABASE_URL: direct, NODE_ENV: "development", STORAGE_DRIVER: "database" });
  await db.query('create table "DemoReady" ("at" timestamptz not null default now())');
}
await db.end();
