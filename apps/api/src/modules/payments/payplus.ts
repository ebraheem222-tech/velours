import { createHmac, timingSafeEqual } from "node:crypto";
import type { PaymentAdapter } from "./types";
import { ProviderError } from "./types";

/**
 * PayPlus (Israel) payment pages. Docs: https://docs.payplus.co.il (PaymentPages/generateLink,
 * the callback and its "hash" header, Transactions/RefundByTransactionUID). Authentication uses the
 * api-key and secret-key headers. The sandbox host is restapidev.payplus.co.il.
 */
const HOSTS = {
  sandbox: "https://restapidev.payplus.co.il/api/v1.0",
  production: "https://restapi.payplus.co.il/api/v1.0",
};

/** Callback check: header "hash" = base64 HMAC-SHA256 of the JSON body with the secret key; user-agent "PayPlus". */
export function verifyPayPlusHash(headers: Record<string, string | undefined>, rawBody: string, secretKey: string): boolean {
  if (headers["user-agent"] !== "PayPlus") return false;
  const given = headers["hash"];
  if (!given) return false;
  const candidates = [rawBody];
  try {
    candidates.push(JSON.stringify(JSON.parse(rawBody)));
  } catch {
    return false;
  }
  const givenBytes = Buffer.from(given, "base64");
  return candidates.some((m) => {
    const expected = createHmac("sha256", secretKey).update(m).digest();
    return expected.length === givenBytes.length && timingSafeEqual(expected, givenBytes);
  });
}

const get = (o: unknown, ...path: string[]): unknown =>
  path.reduce<unknown>((v, k) => (v && typeof v === "object" ? (v as Record<string, unknown>)[k] : undefined), o);
const str = (v: unknown) => (typeof v === "string" && v.length > 0 ? v : typeof v === "number" ? String(v) : undefined);

export function payplusAdapter(
  keys: { apiKey?: string; secretKey?: string; pageUid?: string; env: "sandbox" | "production" },
  fetcher: typeof fetch = fetch,
): PaymentAdapter {
  const call = async (path: string, body: unknown) => {
    const res = await fetcher(`${HOSTS[keys.env]}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "api-key": keys.apiKey ?? "", "secret-key": keys.secretKey ?? "" },
      body: JSON.stringify(body),
    });
    const json = (await res.json().catch(() => ({}))) as unknown;
    return { ok: res.ok && str(get(json, "results", "status")) === "success", json };
  };
  const decimal = (minor: number) => Math.round(minor) / 100;
  return {
    key: "payplus",
    label: { en: "Credit card (PayPlus)", ar: "بطاقة ائتمان (PayPlus)", he: "כרטיס אשראי (PayPlus)" },
    configured: Boolean(keys.apiKey && keys.secretKey && keys.pageUid),
    async createCheckout(input) {
      const { ok, json } = await call("/PaymentPages/generateLink", {
        payment_page_uid: keys.pageUid,
        charge_method: 1,
        amount: decimal(input.amountMinor),
        currency_code: input.currency,
        language_code: input.locale === "ar" ? "ar" : input.locale === "he" ? "he" : "en",
        sendEmailApproval: false,
        sendEmailFailure: false,
        send_failure_callback: true,
        expiry_datetime: "30",
        refURL_success: input.urls.success,
        refURL_failure: input.urls.cancel,
        refURL_cancel: input.urls.cancel,
        refURL_callback: input.urls.webhook,
        more_info: input.paymentId,
        more_info_1: input.orderNumber,
        customer: { customer_name: input.customer.name, email: input.customer.email, phone: input.customer.phone },
        items: [{ name: `Order ${input.orderNumber}`, quantity: 1, price: decimal(input.amountMinor) }],
      });
      const url = str(get(json, "data", "payment_page_link"));
      const ref = str(get(json, "data", "page_request_uid"));
      if (!ok || !url?.startsWith("https://") || !ref) {
        throw new ProviderError(str(get(json, "results", "description")) ?? "PayPlus did not create a payment page");
      }
      return { redirectUrl: url, providerRef: ref };
    },
    async parseWebhook({ headers, rawBody }) {
      if (!keys.secretKey) return { kind: "rejected", status: 503, reason: "payplus not configured" };
      if (!verifyPayPlusHash(headers, rawBody, keys.secretKey)) return { kind: "rejected", status: 401, reason: "bad hash" };
      const body = JSON.parse(rawBody) as unknown;
      const tx = get(body, "transaction");
      const uid = str(get(tx, "uid"));
      const code = str(get(tx, "status_code"));
      if (!uid || !code) return { kind: "rejected", status: 400, reason: "no transaction" };
      const amount = Number(get(tx, "amount"));
      return {
        kind: "event",
        eventId: `${uid}:${code}`,
        type: str(get(body, "transaction_type")) ?? "transaction",
        paymentId: str(get(tx, "more_info")),
        providerRef: str(get(tx, "payment_request_uid")),
        outcome: code === "000" ? "succeeded" : "failed",
        amountMinor: Number.isFinite(amount) ? Math.round(amount * 100) : undefined,
        currency: str(get(tx, "currency"))?.toUpperCase(),
        data: { transactionUid: uid },
        payload: { uid, status_code: code, more_info: get(tx, "more_info") },
      };
    },
    async refund(payment, amountMinor) {
      const uid = payment.data.transactionUid;
      if (!uid) return { ok: false, message: "PayPlus transaction not recorded" };
      const { ok, json } = await call("/Transactions/RefundByTransactionUID", { transaction_uid: uid, amount: decimal(amountMinor) });
      if (!ok) return { ok: false, message: str(get(json, "results", "description")) ?? "PayPlus refused the refund" };
      return { ok: true, providerRef: str(get(json, "data", "transaction", "uid")) ?? null };
    },
  };
}
