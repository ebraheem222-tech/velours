/**
 * Writes the API description (OpenAPI 3.1) to docs/openapi.json, from the same route declarations
 * that validate requests. The running API also serves it at /api/v1/openapi.json.
 *
 *   npm run openapi --workspace @velours/api
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createApp } from "../app";
import { loadEnv } from "../config/env";
import { openApiDocument } from "../lib/http";
import { repoRoot } from "../lib/root";
import { createServices } from "../services";

const ROOT = repoRoot(import.meta.url);
// Nothing is read from or written to a database: building the routes registers their descriptions.
const env = loadEnv({ ...process.env, NODE_ENV: "test", LOG_LEVEL: "silent", RUN_WORKER: "false" });
const svc = await createServices(env);
createApp(svc);
const spec = openApiDocument(process.env.API_PUBLIC_URL ?? "https://your-store.example/");
const file = resolve(ROOT, "docs/openapi.json");
mkdirSync(resolve(ROOT, "docs"), { recursive: true });
writeFileSync(file, `${JSON.stringify(spec, null, 2)}\n`);
const paths = Object.keys(spec.paths ?? {}).length;
const operations = Object.values(spec.paths ?? {}).reduce((n, p) => n + Object.keys(p ?? {}).length, 0);
console.log(`docs/openapi.json: ${paths} paths, ${operations} operations`);
await svc.close?.();
