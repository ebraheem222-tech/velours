import type { Logger } from "./logger";

/**
 * Background jobs. With REDIS_URL set, jobs go through BullMQ (durable, shared by several API
 * processes, retried with back-off). Without Redis, a small in-process runner is used: fine for
 * development and a single server. Work that must never be lost (emails, SMS) is also written to
 * the outbox table first, so a restart only delays it.
 */
export type JobHandler = (data: Record<string, unknown>) => Promise<void>;

export interface Jobs {
  readonly kind: "bullmq" | "memory";
  register(name: string, handler: JobHandler): void;
  enqueue(name: string, data?: Record<string, unknown>, opts?: { delayMs?: number; jobId?: string }): Promise<void>;
  /** Run a job every `everyMs` milliseconds. */
  repeat(name: string, everyMs: number): Promise<void>;
  start(): Promise<void>;
  close(): Promise<void>;
}

export function memoryJobs(logger: Logger): Jobs {
  const handlers = new Map<string, JobHandler>();
  const timers = new Set<NodeJS.Timeout>();
  const pending = new Set<string>();
  const repeats: { name: string; everyMs: number }[] = [];
  let started = false;

  async function run(name: string, data: Record<string, unknown>, attempt = 1): Promise<void> {
    const h = handlers.get(name);
    if (!h) return;
    try {
      await h(data);
    } catch (err) {
      logger.warn({ err, job: name, attempt }, "job failed");
      if (attempt < 5) {
        const t = setTimeout(() => {
          timers.delete(t);
          void run(name, data, attempt + 1);
        }, 2 ** attempt * 1000);
        timers.add(t);
      }
    }
  }

  return {
    kind: "memory",
    register(name, handler) {
      handlers.set(name, handler);
    },
    async enqueue(name, data = {}, opts = {}) {
      if (opts.jobId) {
        if (pending.has(opts.jobId)) return;
        pending.add(opts.jobId);
      }
      const t = setTimeout(() => {
        timers.delete(t);
        if (opts.jobId) pending.delete(opts.jobId);
        void run(name, data);
      }, opts.delayMs ?? 0);
      timers.add(t);
    },
    async repeat(name, everyMs) {
      repeats.push({ name, everyMs });
      if (started) {
        const t = setInterval(() => void run(name, {}), everyMs);
        timers.add(t);
      }
    },
    async start() {
      started = true;
      for (const r of repeats) {
        const t = setInterval(() => void run(r.name, {}), r.everyMs);
        timers.add(t);
      }
    },
    async close() {
      for (const t of timers) clearTimeout(t);
      timers.clear();
    },
  };
}

/**
 * Jobs where the API runs as functions (src/vercel.ts): between requests nothing runs there, so timers
 * would never fire. A job starts at once, and `keepAlive` asks the host to let it finish after the
 * answer is sent; repeated jobs run with a request, once their time has come (`tick`). A job for later
 * is left to the repeated ones: the outbox knows itself when a message is due.
 */
export function requestJobs(logger: Logger, keepAlive: (work: Promise<unknown>) => void): Jobs & { tick(): void } {
  const handlers = new Map<string, JobHandler>();
  const repeats: { name: string; everyMs: number; last: number }[] = [];
  const run = (name: string, data: Record<string, unknown>) => {
    const h = handlers.get(name);
    if (h) keepAlive(h(data).catch((err: unknown) => logger.warn({ err, job: name }, "job failed")));
  };
  return {
    kind: "memory",
    register: (name, handler) => void handlers.set(name, handler),
    async enqueue(name, data = {}, opts = {}) {
      if (!opts.delayMs) run(name, data);
    },
    async repeat(name, everyMs) {
      repeats.push({ name, everyMs, last: Date.now() });
    },
    async start() {},
    async close() {},
    tick() {
      const now = Date.now();
      for (const r of repeats)
        if (now - r.last >= r.everyMs) {
          r.last = now;
          run(r.name, {});
        }
    },
  };
}

export async function bullJobs(redisUrl: string, logger: Logger, runWorker: boolean): Promise<Jobs> {
  const { Queue, Worker } = await import("bullmq");
  const { Redis } = await import("ioredis");
  const connection = new Redis(redisUrl, { maxRetriesPerRequest: null });
  const queue = new Queue("velours", { connection });
  const handlers = new Map<string, JobHandler>();
  let worker: InstanceType<typeof Worker> | undefined;
  return {
    kind: "bullmq",
    register(name, handler) {
      handlers.set(name, handler);
    },
    async enqueue(name, data = {}, opts = {}) {
      await queue.add(name, data, {
        delay: opts.delayMs,
        jobId: opts.jobId,
        attempts: 5,
        backoff: { type: "exponential", delay: 2000 },
        removeOnComplete: 1000,
        removeOnFail: 5000,
      });
    },
    async repeat(name, everyMs) {
      await queue.upsertJobScheduler(`repeat:${name}`, { every: everyMs }, { name, data: {} });
    },
    async start() {
      if (!runWorker) return;
      worker = new Worker(
        "velours",
        async (job) => {
          const h = handlers.get(job.name);
          if (h) await h(job.data as Record<string, unknown>);
        },
        { connection, concurrency: 4 },
      );
      worker.on("failed", (job, err) => logger.warn({ err, job: job?.name }, "job failed"));
    },
    async close() {
      await worker?.close();
      await queue.close();
      connection.disconnect();
    },
  };
}
