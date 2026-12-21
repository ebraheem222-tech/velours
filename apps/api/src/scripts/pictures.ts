import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { loadEnv } from "../config/env";
import { repoRoot } from "../lib/root";
import { createServices } from "../services";
import { fingerprint, storeDemoPicture } from "./demo-pictures";

/**
 * Puts redrawn demo pictures (assets/renders) into a store that already has the demo catalogue:
 * npm run db:pictures. Only pictures marked as demo are touched, never the merchant's own uploads.
 * The old files stay in storage, because orders placed earlier still show them.
 */
const ROOT = repoRoot(import.meta.url);
try {
  process.loadEnvFile(resolve(ROOT, ".env.local"));
} catch {
  // defaults apply
}

const svc = await createServices(loadEnv());
const rows = await svc.db.media.findMany({ where: { isDemo: true, storageKey: { startsWith: "demo/" } } });
let replaced = 0;
let same = 0;
for (const m of rows) {
  // demo/products/noir-velours.3f2a….webp  →  demo/products/noir-velours  →  assets/renders/products/noir-velours.png
  const key = m.storageKey.replace(/(\.[0-9a-f]{10})?\.webp$/, "");
  const file = resolve(ROOT, "assets/renders", `${key.slice("demo/".length)}.png`);
  if (!existsSync(file)) continue;
  if (m.storageKey === `${key}.${fingerprint(file)}.webp`) {
    same++;
    continue;
  }
  await svc.db.media.update({ where: { id: m.id }, data: await storeDemoPicture(svc, file, key) });
  replaced++;
  process.stdout.write(".");
}
console.log(`\n  demo pictures: ${replaced} replaced, ${same} already up to date`);
await svc.close?.();
process.exit(0);
