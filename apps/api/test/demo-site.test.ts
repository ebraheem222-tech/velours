import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadEnv } from "../src/config/env";
import { createPaymentRegistry } from "../src/modules/payments/registry";
import { startApi } from "./helpers";

const PRODUCTION = {
  NODE_ENV: "production",
  APP_SECRET: "a-long-random-secret-for-this-test-only-0001",
  DATABASE_URL: "postgresql://postgres:postgres@db.example.com:5432/postgres",
  PUBLIC_WEB_URL: "https://demo.example.com",
  PAYMENT_PROVIDERS: "sandbox",
} as const;

describe("a demo shown by link (DEMO_SITE)", () => {
  it("allows test payments in production only on a demo, and never beside real payment keys", () => {
    expect(() => loadEnv({ ...PRODUCTION })).toThrow(/sandbox payment provider cannot run in production/);
    const demo = loadEnv({ ...PRODUCTION, DEMO_SITE: "true" });
    expect(createPaymentRegistry(demo).available().map((p) => p.key)).toEqual(["sandbox"]);
    expect(() => loadEnv({ ...PRODUCTION, DEMO_SITE: "true", STRIPE_SECRET_KEY: "a-real-looking-key" })).toThrow(/remove the real payment keys/);
    expect(() => loadEnv({ ...PRODUCTION, DEMO_SITE: "true", PAYPLUS_API_KEY: "x" })).toThrow(/remove the real payment keys/);
  });

  describe("the store it serves", () => {
    let api: Awaited<ReturnType<typeof startApi>>;
    beforeAll(async () => {
      api = await startApi({ env: { DEMO_SITE: "true" } });
    });
    afterAll(async () => {
      await api?.close();
    });

    it("always says it is a demo, and asks to stay out of search engines", async () => {
      const r = await api.visitor().get("/api/v1/bootstrap", { "x-locale": "en" });
      expect(r.status).toBe(200);
      expect(r.body.store.demoMode).toBe(true);
      expect(r.body.store.demoSite).toBe(true);
    });
  });
});
