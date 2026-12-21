import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { inject } from "vitest";
import { createApp } from "../src/app";
import { loadEnv } from "../src/config/env";
import type { RateLimiter } from "../src/lib/rate-limit";
import { createServices, registerJobs } from "../src/services";

export const WEB = "http://localhost:3050";
export const OWNER_EMAIL = "owner@velours.test";

/** Never limits: most tests make many requests from one address. One test checks the real limiter. */
export const openLimiter: RateLimiter = {
  async hit() {
    return { ok: true, remaining: 999, retryAfterSeconds: 0 };
  },
  async reset() {},
};

/** A clock tests can move forward (elevation windows, payment holds, lead times). */
export function testClock(start = new Date()) {
  let t = start.getTime();
  return {
    now: () => new Date(t),
    advance(minutes: number) {
      t += minutes * 60_000;
    },
  };
}

/** The API on a random port, against the test database prepared in global-setup.ts. */
export async function startApi(opts: { now?: () => Date; limiter?: RateLimiter; env?: Record<string, string> } = {}) {
  const env = loadEnv({
    ...process.env,
    NODE_ENV: "test",
    DATABASE_URL: inject("databaseUrl"),
    // PGlite runs a single Postgres session: one connection keeps requests from interleaving
    // (the API does the same for the development database). A real server gets a normal pool.
    DATABASE_POOL_MAX: inject("realPostgres") ? "10" : "1",
    LOCAL_STORAGE_DIR: inject("storageDir"),
    LOG_LEVEL: process.env.TEST_LOG_LEVEL ?? "silent",
    PAYMENT_PROVIDERS: "sandbox",
    RUN_WORKER: "false",
    PUBLIC_WEB_URL: WEB,
    API_PUBLIC_URL: "http://localhost:4050",
    ...opts.env,
  });
  const svc = await createServices(env, { limiter: opts.limiter ?? openLimiter, ...(opts.now ? { now: opts.now } : {}) });
  registerJobs(svc);
  const app = createApp(svc);
  const server = await new Promise<Server>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return {
    svc,
    base,
    /** A browser-like visitor with its own cookies. */
    visitor: () => new Client(base),
    /** A visitor from an address on the internet (the API must trust one proxy: TRUST_PROXY=1). */
    from: (ip: string) => {
      const c = new Client(base);
      c.headers["X-Forwarded-For"] = ip;
      return c;
    },
    async close() {
      await new Promise((r) => server.close(r));
      await svc.close();
    },
  };
}

export interface Res<T = any> {
  status: number;
  body: T;
  headers: Headers;
}

/** Sends what the storefront sends: JSON, the X-Velours header and the shop's Origin, with a cookie jar. */
export class Client {
  cookies = new Map<string, string>();
  headers: Record<string, string> = { "X-Velours": "1", Origin: WEB };
  constructor(readonly base: string) {}

  async req<T = any>(method: string, path: string, body?: unknown, extra: Record<string, string> = {}): Promise<Res<T>> {
    const res = await fetch(this.base + path, {
      method,
      headers: {
        ...this.headers,
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(this.cookies.size ? { Cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ") } : {}),
        ...extra,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      redirect: "manual",
    });
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(";");
      const i = pair!.indexOf("=");
      const name = pair!.slice(0, i);
      const value = pair!.slice(i + 1);
      if (!value || /max-age=0|expires=thu, 01 jan 1970/i.test(c)) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
    const text = await res.text();
    let parsed: unknown = text;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      // not JSON (CSV and so on)
    }
    return { status: res.status, body: parsed as T, headers: res.headers };
  }
  get<T = any>(path: string, extra?: Record<string, string>) {
    return this.req<T>("GET", path, undefined, extra);
  }
  post<T = any>(path: string, body: unknown = {}, extra?: Record<string, string>) {
    return this.req<T>("POST", path, body, extra);
  }
  put<T = any>(path: string, body: unknown = {}, extra?: Record<string, string>) {
    return this.req<T>("PUT", path, body, extra);
  }
  patch<T = any>(path: string, body: unknown = {}, extra?: Record<string, string>) {
    return this.req<T>("PATCH", path, body, extra);
  }
  del<T = any>(path: string, extra?: Record<string, string>) {
    return this.req<T>("DELETE", path, undefined, extra);
  }
  /** A file upload (multipart form), as the admin's media library sends it. */
  async upload<T = any>(path: string, file: { name: string; type: string; bytes: Uint8Array }, fields: Record<string, string> = {}): Promise<Res<T>> {
    const form = new FormData();
    form.set("file", new Blob([file.bytes], { type: file.type }), file.name);
    for (const [k, v] of Object.entries(fields)) form.set(k, v);
    const res = await fetch(this.base + path, {
      method: "POST",
      headers: { ...this.headers, ...(this.cookies.size ? { Cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ") } : {}) },
      body: form,
    });
    const text = await res.text();
    return { status: res.status, body: (text ? JSON.parse(text) : null) as T, headers: res.headers };
  }
}

/** Signs in to the admin as the seeded owner. A fresh sign-in may do sensitive things for 10 minutes. */
export async function ownerClient(api: { visitor(): Client }) {
  const c = api.visitor();
  const r = await c.post("/api/v1/admin/auth/login", { email: OWNER_EMAIL, password: inject("ownerPassword") });
  if (r.status !== 200) throw new Error(`owner sign-in failed: ${r.status} ${JSON.stringify(r.body)}`);
  return c;
}

export const idem = () => ({ "Idempotency-Key": `test-${crypto.randomUUID()}` });

/** The first pickup day and time that is open for the visitor's bag. */
export async function firstPickupSlot(c: Client) {
  const r = await c.get("/api/v1/checkout/availability?fulfillment=PICKUP&days=35");
  const day = (r.body.days as { day: string; open: boolean; slots: { key: string; available: boolean }[] }[]).find(
    (d) => d.open && d.slots.some((s) => s.available),
  );
  if (!day) throw new Error("no open pickup day in the next 35 days");
  return { date: day.day, slot: day.slots.find((s) => s.available)!.key };
}

export const buyer = (n: string) => ({
  name: "Test Buyer",
  email: `buyer-${n}@example.com`,
  phone: "050-1234567",
  paymentProvider: "sandbox",
  acceptTerms: true as const,
  locale: "en" as const,
});

/** A plain product anyone can buy without choosing options, and the price the shop shows for it. */
export async function simpleProduct(c: Client) {
  const list = await c.get("/api/v1/products?pageSize=48");
  if (list.status !== 200) throw new Error(`product list: ${list.status}`);
  for (const card of list.body.items) {
    if (card.type !== "STANDARD") continue;
    const d = (await c.get(`/api/v1/products/${card.slug}`)).body.product;
    if (d.optionGroups.some((g: { required: boolean }) => g.required)) continue;
    const variant = d.variants.find((v: { isDefault: boolean; inStock: boolean }) => v.isDefault && v.inStock) ?? d.variants[0];
    if (variant && !variant.inStock) continue;
    return { id: d.id as string, slug: d.slug as string, variantId: (variant?.id ?? null) as string | null, unitMinor: (variant?.priceMinor ?? card.priceFromMinor) as number };
  }
  throw new Error("no simple product in the demo catalogue");
}

/** A guest places a pickup order for one simple product; payment not yet made. */
export async function placeTestOrder(api: { visitor(): Client }, tag: string, quantity = 1) {
  const c = api.visitor();
  const p = await simpleProduct(c);
  const add = await c.post("/api/v1/cart/items", { productId: p.id, variantId: p.variantId, quantity, options: {} });
  if (add.status !== 201) throw new Error(`add to bag: ${add.status} ${JSON.stringify(add.body)}`);
  const when = await firstPickupSlot(c);
  const placed = await c.post("/api/v1/checkout", { ...buyer(tag), fulfillment: "PICKUP", ...when }, idem());
  if (placed.status !== 201) throw new Error(`checkout: ${placed.status} ${JSON.stringify(placed.body)}`);
  return {
    c,
    orderId: placed.body.orderId as string,
    number: placed.body.number as string,
    token: placed.body.trackingToken as string,
    totalMinor: placed.body.totalMinor as number,
    paymentId: String(placed.body.redirectUrl).split("/sandbox-pay/")[1]!,
    track: `/api/v1/orders/${placed.body.number}?t=${placed.body.trackingToken}`,
  };
}
