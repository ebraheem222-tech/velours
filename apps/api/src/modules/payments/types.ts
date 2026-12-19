import type { LocalizedText } from "@velours/shared";

export interface CheckoutInput {
  paymentId: string;
  orderNumber: string;
  amountMinor: number;
  currency: string;
  locale: string;
  customer: { name: string; email: string; phone: string };
  items: { name: string; quantity: number; unitMinor: number }[];
  urls: { success: string; cancel: string; webhook: string };
}

export interface CheckoutStart {
  redirectUrl: string;
  providerRef: string;
}

export type WebhookResult =
  | {
      kind: "event";
      eventId: string;
      type: string;
      /** Our payment id, when the provider echoes it back. */
      paymentId?: string;
      providerRef?: string;
      outcome: "succeeded" | "failed" | "pending";
      amountMinor?: number;
      currency?: string;
      /** Extra identifiers needed later (for refunds), e.g. a transaction id. */
      data?: Record<string, string>;
      payload: Record<string, unknown>;
    }
  | { kind: "rejected"; status: number; reason: string }
  | { kind: "ignored"; reason: string };

export interface RefundResult {
  ok: boolean;
  providerRef?: string | null;
  message?: string;
}

export interface StoredPaymentRef {
  id: string;
  providerRef: string | null;
  amountMinor: number;
  currency: string;
  data: Record<string, string>;
}

export interface PaymentAdapter {
  key: string;
  label: LocalizedText;
  /** False when keys are missing; the checkout then hides this method. */
  configured: boolean;
  createCheckout(input: CheckoutInput): Promise<CheckoutStart>;
  parseWebhook(input: { headers: Record<string, string | undefined>; rawBody: string }): Promise<WebhookResult>;
  refund(payment: StoredPaymentRef, amountMinor: number, idempotencyKey: string): Promise<RefundResult>;
}

export class ProviderError extends Error {}
