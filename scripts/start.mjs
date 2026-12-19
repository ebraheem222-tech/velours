// npm start: runs the built store on one server (after npm run build).
// The API, storefront and admin each listen on their own port; put a reverse proxy (or the
// platform's router) in front of the storefront port only: it forwards /api and /admin itself.
// In Docker each app runs in its own container instead (see docker-compose.yml).
import { existsSync } from "node:fs";
import { loadLocalEnv, root, runApps } from "./run.mjs";

if (process.env.NODE_ENV !== "production") loadLocalEnv();
process.env.NODE_ENV = "production";

const missing = [
  ["apps/api/dist/server.js", "API"],
  ["apps/web/.next/BUILD_ID", "storefront"],
  ["apps/admin/.next/BUILD_ID", "admin"],
].filter(([file]) => !existsSync(`${root}${file}`));
if (missing.length) {
  console.error(`[run] not built yet: ${missing.map(([, n]) => n).join(", ")}. Run "npm run build" first.`);
  process.exit(1);
}

runApps([
  { name: "api", folder: "api", script: "start" },
  { name: "web", folder: "web", script: "start" },
  { name: "admin", folder: "admin", script: "start" },
]);
