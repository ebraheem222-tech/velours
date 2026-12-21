import { resolve } from "node:path";
import { Redis } from "ioredis";
import type { AppEnv } from "./config/env";
import type { Services } from "./lib/context";
import { createDb } from "./lib/db";
import { createLogger } from "./lib/logger";
import { bullJobs, memoryJobs } from "./lib/queue";
import { memoryLimiter, redisLimiter } from "./lib/rate-limit";
import { databaseStorage, localStorage, s3Storage } from "./lib/storage";
import { createPaymentRegistry } from "./modules/payments/registry";
import { expireOrders } from "./modules/orders/service";
import { flushOutbox } from "./modules/notifications/outbox";

export async function createServices(env: AppEnv, overrides: Partial<Services> = {}): Promise<Services & { close(): Promise<void> }> {
  const logger = overrides.logger ?? createLogger(env.LOG_LEVEL);
  const db = overrides.db ?? createDb(env.DATABASE_URL, env.DATABASE_POOL_MAX);
  const redis = env.REDIS_URL && !overrides.limiter ? new Redis(env.REDIS_URL, { maxRetriesPerRequest: 2, lazyConnect: false }) : null;
  const jobs = overrides.jobs ?? (env.REDIS_URL ? await bullJobs(env.REDIS_URL, logger, env.runWorker) : memoryJobs(logger));
  const limiter = overrides.limiter ?? (redis ? redisLimiter(redis) : memoryLimiter());
  const storage =
    overrides.storage ??
    (env.STORAGE_DRIVER === "s3" ? s3Storage(env) : env.STORAGE_DRIVER === "database" ? databaseStorage(db) : localStorage(env, resolve(process.cwd(), env.LOCAL_STORAGE_DIR)));
  const payments = overrides.payments ?? createPaymentRegistry(env);
  const svc: Services = { env, db, logger, jobs, limiter, storage, payments, now: overrides.now ?? (() => new Date()) };
  return {
    ...svc,
    async close() {
      await jobs.close();
      await redis?.quit().catch(() => undefined);
      await db.$disconnect();
    },
  };
}

/** Background work: sending messages, releasing unpaid orders, tidying old rows. */
export function registerJobs(svc: Services) {
  svc.jobs.register("outbox:flush", async () => {
    await flushOutbox(svc);
  });
  svc.jobs.register("orders:expire", async () => {
    await expireOrders(svc);
  });
  svc.jobs.register("cleanup", async () => {
    const now = svc.now();
    const days = (n: number) => new Date(now.getTime() - n * 86_400_000);
    await svc.db.session.deleteMany({ where: { OR: [{ expiresAt: { lt: now } }, { revokedAt: { lt: days(7) } }] } });
    await svc.db.idempotencyRecord.deleteMany({ where: { expiresAt: { lt: now } } });
    await svc.db.passwordReset.deleteMany({ where: { expiresAt: { lt: days(1) } } });
    // Visitors' bags nobody has touched for two months.
    await svc.db.cart.deleteMany({ where: { userId: null, updatedAt: { lt: days(60) } } });
    await svc.db.outboxMessage.deleteMany({ where: { status: { in: ["SENT", "SKIPPED"] }, createdAt: { lt: days(90) } } });
  });
}

export async function startJobs(svc: Services) {
  registerJobs(svc);
  if (!svc.env.runWorker) return;
  await svc.jobs.repeat("outbox:flush", 15_000);
  await svc.jobs.repeat("orders:expire", 60_000);
  await svc.jobs.repeat("cleanup", 3_600_000);
  await svc.jobs.start();
}
