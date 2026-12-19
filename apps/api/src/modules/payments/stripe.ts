import { createHmac, timingSafeEqual } from "node:crypto";
import type { PaymentAdapter } from "./types";
import { ProviderError } from "./types";

/**
 * Stripe Checkout (hosted page) through Stripe's REST API, without the SDK.
 * Docs: https://docs.stripe.com/api/checkout/sessions, https://docs.stripe.com/webhooks#verify-manually
 * Test with test-mode keys (sk_test_...) and the Stripe CLI or dashboard webhook endpoint
 * <API_PUBLIC_URL>/api/v1/payments/webhooks/stripe listening for checkout.session.completed,
 * checkout.session.async_payment_succeeded/failed and checkout.session.expired.
 */
const API = "https://api.stripe.com/v1";
export const STRIPE_TOLERANCE_SECONDS = 300;

export function formEncode(value: Record<string, unknown>, prefix = "", out = new URLSearchParams()) {
  for (const [key, inner] of Object.entries(value)) {
    if (inner === undefined || inner === null) continue;
    const name = prefix ? `${prefix}[${key}]` : key;
    if (typeof inner === "object") formEncode(inner as Record<string, unknown>, name, out);
    else out.append(name, String(inner));
  }
  return out;
}

export function verifyStripeSignature(header: string | undefined, rawBody: string, secret: string, nowSeconds = Math.floor(Date.now() / 1000)) {
  if (!header) return "bad_signature" as const;
  let timestamp = "";
  const signatures: string[] = [];
  for (const part of header.split(",")) {
    const [k, v] = part.split("=", 2);
    if (k === "t") timestamp = v ?? "";
    if (k === "v1" && v) signatures.push(v);
  }
  if (!/^\d+$/.test(timestamp) || signatures.length === 0) return "bad_signature" as const;
  const expected = createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest();
  const valid = signatures.some((s) => {
    const given = Buffer.from(s, "hex");
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
  if (!valid) return "bad_signature" as const;
  return Math.abs(nowSeconds - Number(timestamp)) > STRIPE_TOLERANCE_SECONDS ? ("too_old" as const) : ("ok" as const);
}

export function stripeAdapter(keys: { secretKey?: string; webhookSecret?: string }, fetcher: typeof fetch = fetch): PaymentAdapter {
  const call = async (method: string, path: string, body?: URLSearchParams, idem?: string) => {
    const res = await fetcher(`${API}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${keys.secretKey}`,
        ...(body ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
        ...(idem ? { "Idempotency-Key": idem } : {}),
      },
      body: body?.toString(),
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    return { ok: res.ok, json };
  };
  return {
    key: "stripe",
    label: { en: "Card, Apple Pay or Google Pay", ar: "بطاقة أو Apple Pay أو Google Pay", he: "כרטיס, Apple Pay או Google Pay" },
    configured: Boolean(keys.secretKey && keys.webhookSecret),
    async createCheckout(input) {
      const body = formEncode({
        mode: "payment",
        client_reference_id: input.paymentId,
        customer_email: input.customer.email,
        success_url: input.urls.success,
        cancel_url: input.urls.cancel,
        locale: input.locale === "he" ? "auto" : input.locale === "ar" ? "auto" : "en",
        expires_at: Math.floor(Date.now() / 1000) + 31 * 60,
        metadata: { payment_id: input.paymentId, order_number: input.orderNumber },
        payment_intent_data: { metadata: { payment_id: input.paymentId, order_number: input.orderNumber } },
        line_items: {
          0: {
            quantity: 1,
            price_data: {
              currency: input.currency.toLowerCase(),
              unit_amount: input.amountMinor,
              product_data: { name: `Order ${input.orderNumber}` },
            },
          },
        },
      });
      const { ok, json } = await call("POST", "/checkout/sessions", body, `checkout_${input.paymentId}`);
      const url = typeof json.url === "string" ? json.url : "";
      const id = typeof json.id === "string" ? json.id : "";
      if (!ok || !url.startsWith("https://") || !id) {
        const msg = (json.error as { message?: string } | undefined)?.message ?? "Stripe did not create a checkout page";
        throw new ProviderError(msg);
      }
      return { redirectUrl: url, providerRef: id };
    },
    async parseWebhook({ headers, rawBody }) {
      if (!keys.webhookSecret) return { kind: "rejected", status: 503, reason: "stripe not configured" };
      const verdict = verifyStripeSignature(headers["stripe-signature"], rawBody, keys.webhookSecret);
      if (verdict !== "ok") return { kind: "rejected", status: 401, reason: verdict };
      const event = JSON.parse(rawBody) as { id: string; type: string; data: { object: Record<string, unknown> } };
      const s = event.data.object;
      const outcomeByType: Record<string, "succeeded" | "failed" | undefined> = {
        "checkout.session.completed": s.payment_status === "paid" ? "succeeded" : undefined,
        "checkout.session.async_payment_succeeded": "succeeded",
        "checkout.session.async_payment_failed": "failed",
        "checkout.session.expired": "failed",
      };
      const outcome = outcomeByType[event.type];
      if (!outcome) return { kind: "ignored", reason: `event ${event.type}` };
      const intent = typeof s.payment_intent === "string" ? s.payment_intent : undefined;
      return {
        kind: "event",
        eventId: event.id,
        type: event.type,
        paymentId: typeof s.client_reference_id === "string" ? s.client_reference_id : undefined,
        providerRef: typeof s.id === "string" ? s.id : undefined,
        outcome,
        amountMinor: typeof s.amount_total === "number" ? s.amount_total : undefined,
        currency: typeof s.currency === "string" ? s.currency.toUpperCase() : undefined,
        data: intent ? { paymentIntent: intent } : undefined,
        payload: { id: event.id, type: event.type, session: s.id, payment_status: s.payment_status },
      };
    },
    async refund(payment, amountMinor, idem) {
      const intent = payment.data.paymentIntent;
      if (!intent) return { ok: false, message: "Stripe payment intent not recorded" };
      const { ok, json } = await call("POST", "/refunds", formEncode({ payment_intent: intent, amount: amountMinor }), `refund_${idem}`);
      if (!ok) return { ok: false, message: (json.error as { message?: string } | undefined)?.message ?? "Stripe refused the refund" };
      return { ok: true, providerRef: typeof json.id === "string" ? json.id : null };
    },
  };
}
