import { hmac, safeEqual } from "../../lib/crypto";
import type { PaymentAdapter } from "./types";

/**
 * A local test gateway for development and automated tests. It behaves like a hosted payment page:
 * the customer is sent to /sandbox-pay/<payment>, chooses "approve" or "decline", and the result
 * comes back as a signed webhook through the same code path as real providers. It never moves
 * money and the API refuses to start with it in production.
 */
export function sandboxAdapter(opts: { secret: string; webUrl: string; enabled: boolean }): PaymentAdapter {
  const sign = (body: string) => hmac(`sandbox:${opts.secret}`, body);
  return {
    key: "sandbox",
    label: { en: "Test payment (development only)", ar: "دفع تجريبي (للتطوير فقط)", he: "תשלום בדיקה (לפיתוח בלבד)" },
    configured: opts.enabled,
    async createCheckout(input) {
      const ref = `sbx_${input.paymentId}`;
      return { redirectUrl: `${opts.webUrl}/sandbox-pay/${input.paymentId}`, providerRef: ref };
    },
    async parseWebhook({ headers, rawBody }) {
      const given = headers["x-sandbox-signature"];
      if (!given || !safeEqual(given, sign(rawBody))) return { kind: "rejected", status: 401, reason: "bad signature" };
      const body = JSON.parse(rawBody) as {
        id: string;
        paymentId: string;
        outcome: "succeeded" | "failed";
        amountMinor: number;
        currency: string;
      };
      return {
        kind: "event",
        eventId: body.id,
        type: `payment.${body.outcome}`,
        paymentId: body.paymentId,
        providerRef: `sbx_${body.paymentId}`,
        outcome: body.outcome,
        amountMinor: body.amountMinor,
        currency: body.currency,
        data: { transactionId: body.id },
        payload: body as unknown as Record<string, unknown>,
      };
    },
    async refund(payment, _amount, key) {
      return { ok: true, providerRef: `sbx_refund_${key.slice(0, 12)}_${payment.id}` };
    },
  };
}

export function signSandbox(secret: string, body: string) {
  return hmac(`sandbox:${secret}`, body);
}
