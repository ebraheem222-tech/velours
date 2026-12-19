import type { Redis } from "ioredis";

export interface RateLimitResult {
  ok: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export interface RateLimiter {
  hit(key: string, limit: number, windowSeconds: number): Promise<RateLimitResult>;
  reset(key: string): Promise<void>;
}

/** Fixed-window counters in memory. Fine for one API process; use Redis with several. */
export function memoryLimiter(now: () => number = Date.now): RateLimiter {
  const buckets = new Map<string, { count: number; resetAt: number }>();
  let sweeps = 0;
  return {
    async hit(key, limit, windowSeconds) {
      const t = now();
      if (++sweeps % 500 === 0) {
        for (const [k, b] of buckets) if (b.resetAt <= t) buckets.delete(k);
      }
      let b = buckets.get(key);
      if (!b || b.resetAt <= t) {
        b = { count: 0, resetAt: t + windowSeconds * 1000 };
        buckets.set(key, b);
      }
      b.count++;
      return {
        ok: b.count <= limit,
        remaining: Math.max(0, limit - b.count),
        retryAfterSeconds: Math.ceil((b.resetAt - t) / 1000),
      };
    },
    async reset(key) {
      buckets.delete(key);
    },
  };
}

/** Fixed-window counters in Redis, shared by every API process. */
export function redisLimiter(redis: Redis): RateLimiter {
  return {
    async hit(key, limit, windowSeconds) {
      const k = `rl:${key}`;
      const results = await redis.multi().incr(k).pttl(k).exec();
      const count = Number(results?.[0]?.[1] ?? 1);
      let ttl = Number(results?.[1]?.[1] ?? -1);
      if (ttl < 0) {
        await redis.pexpire(k, windowSeconds * 1000);
        ttl = windowSeconds * 1000;
      }
      return { ok: count <= limit, remaining: Math.max(0, limit - count), retryAfterSeconds: Math.ceil(ttl / 1000) };
    },
    async reset(key) {
      await redis.del(`rl:${key}`);
    },
  };
}

/** Named limits used by the routes. */
export const LIMITS = {
  login: { limit: 10, window: 600 },
  register: { limit: 5, window: 3600 },
  passwordReset: { limit: 5, window: 3600 },
  checkout: { limit: 20, window: 600 },
  forms: { limit: 6, window: 600 },
  upload: { limit: 20, window: 600 },
  search: { limit: 120, window: 60 },
  cart: { limit: 120, window: 60 },
  quote: { limit: 240, window: 60 },
  tracking: { limit: 30, window: 600 },
  general: { limit: 600, window: 60 },
  staff: { limit: 1200, window: 60 },
} as const;
export type LimitName = keyof typeof LIMITS;
