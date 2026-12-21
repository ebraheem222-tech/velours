import { createHash } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { createApp } from "./app";
import { loadEnv } from "./config/env";
import { createLogger } from "./lib/logger";
import { requestJobs } from "./lib/queue";
import { createServices, startJobs } from "./services";

/**
 * The API as one function on Vercel, for a demo shown by link (docs/DEPLOY.md, "A demo link"); a store
 * that sells runs src/server.ts instead. Packed by build-vercel.mjs. What differs from a server:
 *
 * - Nothing runs between requests: jobs run with requests (lib/queue.ts, requestJobs).
 * - No disk of its own: files live in the database (lib/storage.ts, databaseStorage).
 * - Requests come through the storefront's own host, whose address hides the visitor's
 *   (VISITORS_SHARE_ADDRESS).
 *
 * The project needs DATABASE_URL and PUBLIC_WEB_URL. APP_SECRET may be given; otherwise it is derived
 * from the database's address, which is a secret itself: changing the database's password signs
 * everybody out.
 */
type Host = { waitUntil?: (work: Promise<unknown>) => void } | undefined;
/** Vercel's handle on the running request (what @vercel/functions uses). */
const host = (): Host => (globalThis as unknown as Record<symbol, { get?: () => Host } | undefined>)[Symbol.for("@vercel/request-context")]?.get?.();

async function start() {
  const given = process.env;
  if (!given.DATABASE_URL || !given.PUBLIC_WEB_URL) throw new Error("Set DATABASE_URL and PUBLIC_WEB_URL in the project's settings");
  const env = loadEnv({
    DEMO_SITE: "true",
    PAYMENT_PROVIDERS: "sandbox",
    STORAGE_DRIVER: "database",
    TRUST_PROXY: "1",
    VISITORS_SHARE_ADDRESS: "true",
    DATABASE_POOL_MAX: "4",
    API_PUBLIC_URL: given.PUBLIC_WEB_URL,
    APP_SECRET: createHash("sha256").update("velours demo\0").update(given.DATABASE_URL).digest("base64url"),
    ...given,
    NODE_ENV: "production",
  });
  const jobs = requestJobs(createLogger(env.LOG_LEVEL), (work) => host()?.waitUntil?.(work));
  const svc = await createServices(env, { jobs });
  await startJobs(svc);
  return { app: createApp(svc), jobs };
}

let started: ReturnType<typeof start> | null = null;

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  try {
    const { app, jobs } = await (started ??= start());
    jobs.tick();
    app(req, res);
  } catch (err) {
    started = null;
    console.error(err instanceof Error ? err.message : err);
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ error: { code: "not_configured", message: "The store is being set up" } }));
  }
}
