// npm run dev: the whole store on this computer.
//   storefront  http://localhost:3050   (the admin is also reached here, at /admin)
//   admin       http://localhost:3060/admin
//   API         http://localhost:4050   (its OpenAPI description: /api/v1/openapi.json)
// With no DATABASE_URL set, it starts the local development database (PGlite on port 5450),
// or uses the one already running there.
//
// npm run preview: the same store and data, but with the built storefront and admin (npm run build).
// Pages open several times faster, as they will on the live server. For showing the store to
// others and trying it on a phone; changes to the code appear only after another build.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { loadLocalEnv, networkAddresses, portInUse, root, runApps } from "./run.mjs";
import { startLocalDatabase } from "./local-db.mjs";

loadLocalEnv();

const built = process.argv.includes("--built");
if (built && !(existsSync(`${root}apps/web/.next/BUILD_ID`) && existsSync(`${root}apps/admin/.next/BUILD_ID`))) {
  console.error('[run] the store is not built yet. Run "npm run build" first.');
  process.exit(1);
}

let db = null;
if (!process.env.DATABASE_URL) {
  if (await portInUse(5450)) console.log("[db] using the local database already running on port 5450");
  else db = await startLocalDatabase();
}

for (const [name, port] of [["API", 4050], ["storefront", 3050], ["admin", 3060]]) {
  if (await portInUse(port)) {
    console.error(`[run] port ${port} (${name}) is already in use. Stop whatever is running there, then try again.`);
    await db?.stop();
    process.exit(1);
  }
}

// Bring the database up to date (safe to repeat), and prepare the store on its very first run.
// (Not spawnSync: the local database may be served by this very process and must keep answering.)
const npm = (args) =>
  new Promise((resolve) => {
    const child = spawn("npm", args, { cwd: `${root}apps/api`, stdio: "inherit", shell: process.platform === "win32" });
    child.on("exit", (code) => resolve(code));
  });
for (const args of [["run", "db:migrate:deploy"], ["run", "db:seed", "--", "--if-new"]]) {
  if ((await npm(args)) !== 0) {
    console.error(`[run] "npm ${args.join(" ")}" failed. See the message above.`);
    await db?.stop();
    process.exit(1);
  }
}

runApps(
  [
    { name: "api", folder: "api", script: "dev" },
    { name: "web", folder: "web", script: built ? "start" : "dev" },
    { name: "admin", folder: "admin", script: built ? "start" : "dev" },
  ],
  { onStop: () => db?.stop() },
);
console.log("[run] storefront http://localhost:3050  admin http://localhost:3050/admin  API http://localhost:4050  (Ctrl+C stops everything)");
for (const ip of networkAddresses()) console.log(`[run] on a phone on the same Wi-Fi: http://${ip}:3050`);
