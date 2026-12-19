import { fileURLToPath } from "node:url";
import { loadEnv } from "./config/env";
import { createApp } from "./app";
import { createServices, startJobs } from "./services";

// Local development reads the shared .env.local at the repository root, when there is one.
if (process.env.NODE_ENV !== "production") {
  try {
    process.loadEnvFile(fileURLToPath(new URL("../../../.env.local", import.meta.url)));
  } catch {
    // no local file: defaults apply
  }
}

const env = loadEnv();
const svc = await createServices(env);
await startJobs(svc);
const app = createApp(svc);

const server = app.listen(env.PORT, () => {
  svc.logger.info({ port: env.PORT, jobs: svc.jobs.kind, storage: svc.storage.driver, payments: svc.payments.available().map((p) => p.key) }, "Velours API ready");
});
server.keepAliveTimeout = 65_000;
server.headersTimeout = 66_000;

let closing = false;
async function shutdown(signal: string) {
  if (closing) return;
  closing = true;
  svc.logger.info({ signal }, "shutting down");
  const force = setTimeout(() => process.exit(1), 10_000);
  force.unref();
  server.close(async () => {
    await svc.close().catch(() => undefined);
    process.exit(0);
  });
}
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("unhandledRejection", (err) => svc.logger.error({ err }, "unhandled rejection"));
