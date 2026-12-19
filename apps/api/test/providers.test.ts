import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { payplusAdapter, verifyPayPlusHash } from "../src/modules/payments/payplus";
import { stripeAdapter, verifyStripeSignature } from "../src/modules/payments/stripe";
import { ProviderError, type CheckoutInput } from "../src/modules/payments/types";

// The real providers' adapters, with a stand-in for the network: each test checks what the adapter
// sends, how it reads the provider's answer, and how it checks the provider's signatures. The
// formats follow Stripe's and PayPlus's published documentation (links in each adapter). A run
// against the providers' own test environments needs the bakery's test keys (docs/TESTING.md).

type Call = { url: string; method: string; headers: Record<string, string>; body: string };
function fakeNetwork(reply: unknown, status = 200) {
  const calls: Call[] = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    calls.push({ url, method: String(init.method), headers: init.headers as Record<string, string>, body: String(init.body ?? "") });
    return new Response(JSON.stringify(reply), { status, headers: { "Content-Type": "application/json" } });
  }) as unknown as typeof fetch;
  return { calls, fetcher };
}

const input: CheckoutInput = {
  paymentId: "pay_123",
  orderNumber: "VL-ABC123",
  amountMinor: 24050,
  currency: "ILS",
  locale: "he",
  customer: { name: "Dana Levi", email: "dana@example.com", phone: "0501234567" },
  items: [{ name: "Noir Velours", quantity: 1, unitMinor: 24050 }],
  urls: { success: "https://store.example/he/order/VL-ABC123", cancel: "https://store.example/he/checkout", webhook: "https://store.example/api/v1/payments/webhooks/x" },
};

describe("Stripe", () => {
  const secret = "whsec_test_secret";
  const keys = { secretKey: "sk_test_key", webhookSecret: secret };
  const now = 1_800_000_000;
  const sign = (body: string, t = now, key = secret) => `t=${t},v1=${createHmac("sha256", key).update(`${t}.${body}`).digest("hex")}`;

  it("checks webhook signatures the way Stripe documents them", () => {
    const body = '{"id":"evt_1"}';
    expect(verifyStripeSignature(sign(body), body, secret, now)).toBe("ok");
    expect(verifyStripeSignature(sign(body), '{"id":"evt_2"}', secret, now)).toBe("bad_signature");
    expect(verifyStripeSignature(sign(body, now, "whsec_other"), body, secret, now)).toBe("bad_signature");
    expect(verifyStripeSignature(undefined, body, secret, now)).toBe("bad_signature");
    expect(verifyStripeSignature("t=abc,v1=00", body, secret, now)).toBe("bad_signature");
    // A replayed notification from more than five minutes ago.
    expect(verifyStripeSignature(sign(body, now - 301), body, secret, now)).toBe("too_old");
    // While a secret is being rotated, Stripe sends one signature per secret.
    const both = `t=${now},v1=${"0".repeat(64)},${sign(body).split(",")[1]}`;
    expect(verifyStripeSignature(both, body, secret, now)).toBe("ok");
  });

  it("opens a hosted checkout page for the exact amount, once per payment", async () => {
    const { calls, fetcher } = fakeNetwork({ id: "cs_test_1", url: "https://checkout.stripe.com/c/pay/cs_test_1" });
    const start = await stripeAdapter(keys, fetcher).createCheckout(input);
    expect(start).toEqual({ redirectUrl: "https://checkout.stripe.com/c/pay/cs_test_1", providerRef: "cs_test_1" });
    const [call] = calls;
    expect(call!.url).toBe("https://api.stripe.com/v1/checkout/sessions");
    expect(call!.method).toBe("POST");
    expect(call!.headers.Authorization).toBe("Bearer sk_test_key");
    expect(call!.headers["Idempotency-Key"]).toBe("checkout_pay_123");
    const form = new URLSearchParams(call!.body);
    expect(form.get("mode")).toBe("payment");
    expect(form.get("client_reference_id")).toBe("pay_123");
    expect(form.get("line_items[0][price_data][unit_amount]")).toBe("24050");
    expect(form.get("line_items[0][price_data][currency]")).toBe("ils");
    expect(form.get("metadata[order_number]")).toBe("VL-ABC123");
    expect(form.get("success_url")).toBe(input.urls.success);
  });

  it("reports Stripe's own reason when it refuses, and never sends the customer to a non-HTTPS page", async () => {
    const refused = fakeNetwork({ error: { message: "Invalid API Key provided" } }, 401);
    await expect(stripeAdapter(keys, refused.fetcher).createCheckout(input)).rejects.toThrow(new ProviderError("Invalid API Key provided"));
    const odd = fakeNetwork({ id: "cs_1", url: "http://checkout.example/" });
    await expect(stripeAdapter(keys, odd.fetcher).createCheckout(input)).rejects.toBeInstanceOf(ProviderError);
  });

  it("turns signed checkout events into payment outcomes", async () => {
    const adapter = stripeAdapter(keys);
    const event = (type: string, object: Record<string, unknown>) => {
      const body = JSON.stringify({ id: `evt_${type}`, type, data: { object } });
      return adapter.parseWebhook({ headers: { "stripe-signature": sign(body, Math.floor(Date.now() / 1000)) }, rawBody: body });
    };
    const session = { id: "cs_1", client_reference_id: "pay_123", amount_total: 24050, currency: "ils", payment_intent: "pi_1" };

    expect(await event("checkout.session.completed", { ...session, payment_status: "paid" })).toMatchObject({
      kind: "event",
      outcome: "succeeded",
      paymentId: "pay_123",
      providerRef: "cs_1",
      amountMinor: 24050,
      currency: "ILS",
      data: { paymentIntent: "pi_1" },
    });
    // Bank transfers and similar complete later: nothing to do until Stripe says so.
    expect(await event("checkout.session.completed", { ...session, payment_status: "unpaid" })).toMatchObject({ kind: "ignored" });
    expect(await event("checkout.session.async_payment_succeeded", session)).toMatchObject({ outcome: "succeeded" });
    expect(await event("checkout.session.async_payment_failed", session)).toMatchObject({ outcome: "failed" });
    expect(await event("checkout.session.expired", session)).toMatchObject({ outcome: "failed" });
    expect(await event("customer.created", {})).toMatchObject({ kind: "ignored" });

    const body = JSON.stringify({ id: "evt_x", type: "checkout.session.completed", data: { object: session } });
    expect(await adapter.parseWebhook({ headers: {}, rawBody: body })).toMatchObject({ kind: "rejected", status: 401 });
    expect(await stripeAdapter({}).parseWebhook({ headers: {}, rawBody: body })).toMatchObject({ kind: "rejected", status: 503 });
  });

  it("refunds through the payment, once per refund request", async () => {
    const { calls, fetcher } = fakeNetwork({ id: "re_1" });
    const stored = { id: "pay_123", providerRef: "cs_1", amountMinor: 24050, currency: "ILS", data: { paymentIntent: "pi_1" } };
    expect(await stripeAdapter(keys, fetcher).refund(stored, 5000, "key_abc")).toEqual({ ok: true, providerRef: "re_1" });
    expect(calls[0]!.url).toBe("https://api.stripe.com/v1/refunds");
    expect(calls[0]!.headers["Idempotency-Key"]).toBe("refund_key_abc");
    expect(Object.fromEntries(new URLSearchParams(calls[0]!.body))).toEqual({ payment_intent: "pi_1", amount: "5000" });

    const refused = fakeNetwork({ error: { message: "Charge has already been refunded" } }, 400);
    expect(await stripeAdapter(keys, refused.fetcher).refund(stored, 5000, "key_abc")).toEqual({ ok: false, message: "Charge has already been refunded" });
    expect((await stripeAdapter(keys, fetcher).refund({ ...stored, data: {} }, 5000, "k")).ok).toBe(false);
  });

  it("stays hidden at checkout until both keys are set", () => {
    expect(stripeAdapter({ secretKey: "sk_test_key" }).configured).toBe(false);
    expect(stripeAdapter(keys).configured).toBe(true);
  });
});

describe("PayPlus", () => {
  const keys = { apiKey: "api_key", secretKey: "secret_key", pageUid: "page-uid", env: "sandbox" as const };
  const hash = (body: string, key = keys.secretKey) => createHmac("sha256", key).update(body).digest("base64");
  const callback = (tx: Record<string, unknown>) => JSON.stringify({ transaction_type: "Charge", transaction: tx });

  it("checks the callback's hash and sender the way PayPlus documents them", () => {
    const body = callback({ uid: "tx1", status_code: "000" });
    expect(verifyPayPlusHash({ "user-agent": "PayPlus", hash: hash(body) }, body, keys.secretKey)).toBe(true);
    expect(verifyPayPlusHash({ "user-agent": "curl/8", hash: hash(body) }, body, keys.secretKey)).toBe(false);
    expect(verifyPayPlusHash({ "user-agent": "PayPlus", hash: hash(body, "other") }, body, keys.secretKey)).toBe(false);
    expect(verifyPayPlusHash({ "user-agent": "PayPlus", hash: hash(body) }, body.replace("000", "001"), keys.secretKey)).toBe(false);
    expect(verifyPayPlusHash({ "user-agent": "PayPlus" }, body, keys.secretKey)).toBe(false);
    // The same JSON, spaced differently on the way, still matches the hash of its compact form.
    const spaced = JSON.stringify(JSON.parse(body), null, 2);
    expect(verifyPayPlusHash({ "user-agent": "PayPlus", hash: hash(body) }, spaced, keys.secretKey)).toBe(true);
  });

  it("creates a payment page in shekels, in the customer's language, with the store's callback", async () => {
    const { calls, fetcher } = fakeNetwork({ results: { status: "success" }, data: { payment_page_link: "https://payments.payplus.co.il/x", page_request_uid: "req_1" } });
    expect(await payplusAdapter(keys, fetcher).createCheckout(input)).toEqual({ redirectUrl: "https://payments.payplus.co.il/x", providerRef: "req_1" });
    const call = calls[0]!;
    expect(call.url).toBe("https://restapidev.payplus.co.il/api/v1.0/PaymentPages/generateLink");
    expect(call.headers).toMatchObject({ "api-key": "api_key", "secret-key": "secret_key" });
    expect(JSON.parse(call.body)).toMatchObject({
      payment_page_uid: "page-uid",
      amount: 240.5,
      currency_code: "ILS",
      language_code: "he",
      more_info: "pay_123",
      refURL_callback: input.urls.webhook,
      items: [{ quantity: 1, price: 240.5 }],
    });

    const live = fakeNetwork({ results: { status: "success" }, data: { payment_page_link: "https://payments.payplus.co.il/y", page_request_uid: "req_2" } });
    await payplusAdapter({ ...keys, env: "production" }, live.fetcher).createCheckout(input);
    expect(live.calls[0]!.url).toBe("https://restapi.payplus.co.il/api/v1.0/PaymentPages/generateLink");
  });

  it("reports PayPlus's own reason when it refuses", async () => {
    const refused = fakeNetwork({ results: { status: "error", description: "page uid not found" } });
    await expect(payplusAdapter(keys, refused.fetcher).createCheckout(input)).rejects.toThrow(new ProviderError("page uid not found"));
  });

  it("turns signed callbacks into payment outcomes", async () => {
    const adapter = payplusAdapter(keys);
    const send = (tx: Record<string, unknown>) => {
      const body = callback(tx);
      return adapter.parseWebhook({ headers: { "user-agent": "PayPlus", hash: hash(body) }, rawBody: body });
    };
    const tx = { uid: "tx1", payment_request_uid: "req_1", more_info: "pay_123", amount: 240.5, currency: "ils" };
    expect(await send({ ...tx, status_code: "000" })).toMatchObject({
      kind: "event",
      eventId: "tx1:000",
      outcome: "succeeded",
      paymentId: "pay_123",
      providerRef: "req_1",
      amountMinor: 24050,
      currency: "ILS",
      data: { transactionUid: "tx1" },
    });
    expect(await send({ ...tx, status_code: "003" })).toMatchObject({ outcome: "failed" });
    expect(await send({ amount: 1 })).toMatchObject({ kind: "rejected", status: 400 });
    const body = callback({ ...tx, status_code: "000" });
    expect(await adapter.parseWebhook({ headers: { "user-agent": "PayPlus", hash: "bm9wZQ==" }, rawBody: body })).toMatchObject({ kind: "rejected", status: 401 });
  });

  it("refunds by transaction, in shekels", async () => {
    const { calls, fetcher } = fakeNetwork({ results: { status: "success" }, data: { transaction: { uid: "rf_1" } } });
    const stored = { id: "pay_123", providerRef: "req_1", amountMinor: 24050, currency: "ILS", data: { transactionUid: "tx1" } };
    expect(await payplusAdapter(keys, fetcher).refund(stored, 5000, "k")).toEqual({ ok: true, providerRef: "rf_1" });
    expect(calls[0]!.url).toBe("https://restapidev.payplus.co.il/api/v1.0/Transactions/RefundByTransactionUID");
    expect(JSON.parse(calls[0]!.body)).toEqual({ transaction_uid: "tx1", amount: 50 });

    const refused = fakeNetwork({ results: { status: "error", description: "amount exceeds" } });
    expect(await payplusAdapter(keys, refused.fetcher).refund(stored, 5000, "k")).toEqual({ ok: false, message: "amount exceeds" });
  });
});
