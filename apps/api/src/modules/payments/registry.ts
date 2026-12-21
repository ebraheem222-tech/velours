import type { AppEnv } from "../../config/env";
import { payplusAdapter } from "./payplus";
import { sandboxAdapter } from "./sandbox";
import { stripeAdapter } from "./stripe";
import type { PaymentAdapter } from "./types";

export interface PaymentRegistry {
  get(key: string): PaymentAdapter | undefined;
  /** Providers switched on in PAYMENT_PROVIDERS whose keys are present. */
  available(): PaymentAdapter[];
}

export function createPaymentRegistry(env: AppEnv, fetcher: typeof fetch = fetch): PaymentRegistry {
  // In production only on a demo site, which refuses to start with real payment keys (config/env.ts).
  const sandboxAllowed = env.DEMO_SITE || (!env.isProduction && (env.isTest || env.ALLOW_SANDBOX_PAYMENTS || env.NODE_ENV === "development"));
  const all: PaymentAdapter[] = [
    sandboxAdapter({ secret: env.appSecret, webUrl: env.PUBLIC_WEB_URL, enabled: sandboxAllowed }),
    stripeAdapter({ secretKey: env.STRIPE_SECRET_KEY, webhookSecret: env.STRIPE_WEBHOOK_SECRET }, fetcher),
    payplusAdapter(
      { apiKey: env.PAYPLUS_API_KEY, secretKey: env.PAYPLUS_SECRET_KEY, pageUid: env.PAYPLUS_PAGE_UID, env: env.PAYPLUS_ENV },
      fetcher,
    ),
  ];
  const enabled = new Set(env.paymentProviders);
  const byKey = new Map(all.map((a) => [a.key, a]));
  return {
    get: (key) => (enabled.has(key) ? byKey.get(key) : undefined),
    available: () => all.filter((a) => enabled.has(a.key) && a.configured),
  };
}
