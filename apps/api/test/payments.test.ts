import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { signSandbox } from "../src/modules/payments/sandbox";
import { expireOrders } from "../src/modules/orders/service";
import { idem, ownerClient, placeTestOrder, startApi, testClock } from "./helpers";

const clock = testClock();
let api: Awaited<ReturnType<typeof startApi>>;
beforeAll(async () => {
  api = await startApi({ now: clock.now });
});
afterAll(async () => {
  await api?.close();
});

/** What a payment provider would send: a signed notification. */
async function webhook(body: Record<string, unknown>, signature?: string) {
  const raw = JSON.stringify(body);
  const res = await fetch(`${api.base}/api/v1/payments/webhooks/sandbox`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-sandbox-signature": signature ?? signSandbox(api.svc.env.appSecret, raw) },
    body: raw,
  });
  return { status: res.status, body: (await res.json()) as any };
}

const event = (o: { paymentId: string; amountMinor: number; outcome?: "succeeded" | "failed"; id?: string }) => ({
  id: o.id ?? `evt_${crypto.randomUUID()}`,
  paymentId: o.paymentId,
  outcome: o.outcome ?? "succeeded",
  amountMinor: o.amountMinor,
  currency: "ILS",
});

describe("payment notifications", () => {
  it("rejects a notification with a wrong or missing signature", async () => {
    const o = await placeTestOrder(api, "badsig");
    const forged = await webhook(event({ paymentId: o.paymentId, amountMinor: o.totalMinor }), "0".repeat(64));
    expect(forged.status).toBe(401);
    const order = await o.c.get(o.track);
    expect(order.body.paymentStatus).not.toBe("PAID");
  });

  it("applies each event once, even when the provider sends it again", async () => {
    const o = await placeTestOrder(api, "replay");
    const e = event({ paymentId: o.paymentId, amountMinor: o.totalMinor });
    const first = await webhook(e);
    expect(first.status).toBe(200);
    expect(first.body.matched).toBe(true);
    const second = await webhook(e);
    expect(second.status).toBe(200);
    expect(second.body.duplicate).toBe(true);
    expect((await o.c.get(o.track)).body.paymentStatus).toBe("PAID");
    expect(await api.svc.db.paymentEvent.count({ where: { eventId: e.id } })).toBe(1);
  });

  it("does not accept a payment for the wrong amount", async () => {
    const o = await placeTestOrder(api, "mismatch");
    const r = await webhook(event({ paymentId: o.paymentId, amountMinor: 100 }));
    expect(r.status).toBe(200);
    const order = await o.c.get(o.track);
    expect(order.body.status).toBe("PENDING_PAYMENT");
    expect(order.body.paymentStatus).not.toBe("PAID");
    const p = await api.svc.db.payment.findUniqueOrThrow({ where: { id: o.paymentId } });
    expect(p.status).toBe("FAILED");
  });

  it("keeps a declined order open for another try, and lets it be paid again", async () => {
    const o = await placeTestOrder(api, "declined");
    const declined = await o.c.post(`/api/v1/payments/sandbox/${o.paymentId}/complete`, { outcome: "failed" });
    expect(declined.status).toBe(200);
    expect(declined.body.redirectUrl).toContain("cancelled=1");
    const after = await o.c.get(o.track);
    expect(after.body.status).toBe("PENDING_PAYMENT");
    expect(after.body.paymentStatus).toBe("FAILED");

    const retry = await o.c.post(`/api/v1/orders/${o.number}/pay`, { t: o.token });
    expect(retry.status).toBe(200);
    const newPayment = String(retry.body.redirectUrl).split("/sandbox-pay/")[1]!;
    expect(newPayment).not.toBe(o.paymentId);
    await o.c.post(`/api/v1/payments/sandbox/${newPayment}/complete`, { outcome: "succeeded" });
    expect((await o.c.get(o.track)).body.paymentStatus).toBe("PAID");
  });

  it("refunds a second payment for an order that is already paid", async () => {
    const o = await placeTestOrder(api, "double");
    await webhook(event({ paymentId: o.paymentId, amountMinor: o.totalMinor }));
    // A second payment attempt is started and also succeeds (two browser tabs, say).
    const second = await api.svc.db.payment.create({ data: { orderId: o.orderId, provider: "sandbox", amountMinor: o.totalMinor, currency: "ILS", status: "CREATED" } });
    await webhook(event({ paymentId: second.id, amountMinor: o.totalMinor }));
    const refunds = await api.svc.db.refund.findMany({ where: { paymentId: second.id } });
    expect(refunds.map((r) => r.amountMinor)).toEqual([o.totalMinor]);
  });

  it("releases an unpaid order when its time runs out, and still honours a late payment", async () => {
    const o = await placeTestOrder(api, "expire");
    clock.advance(24 * 60);
    expect(await expireOrders(api.svc)).toBeGreaterThanOrEqual(1);
    expect((await o.c.get(o.track)).body.status).toBe("EXPIRED");
    // The bank confirms the money after all: the order comes back as paid instead of losing it.
    await webhook(event({ paymentId: o.paymentId, amountMinor: o.totalMinor }));
    expect((await o.c.get(o.track)).body.paymentStatus).toBe("PAID");
  });
});

describe("refunds from the admin", () => {
  // Its own API with the real clock: the tests above moved theirs a day ahead.
  let live: Awaited<ReturnType<typeof startApi>>;
  beforeAll(async () => {
    live = await startApi();
  });
  afterAll(async () => {
    await live?.close();
  });

  it("refunds in parts, never more than was paid, once per request", async () => {
    const api = live;
    const o = await placeTestOrder(api, "refund", 2);
    await o.c.post(`/api/v1/payments/sandbox/${o.paymentId}/complete`, { outcome: "succeeded" });
    const owner = await ownerClient(api);
    const path = `/api/v1/admin/orders/${o.orderId}/refund`;

    const noKey = await owner.post(path, { amountMinor: 500, reason: "Test refund" });
    expect(noKey.status).toBe(400);

    const key = idem();
    const part = await owner.post(path, { amountMinor: 500, reason: "Broken box" }, key);
    expect(part.status).toBe(200);
    const sameAgain = await owner.post(path, { amountMinor: 500, reason: "Broken box" }, key);
    expect(sameAgain.status).toBe(200);
    expect((await o.c.get(o.track)).body.paymentStatus).toBe("PARTIALLY_REFUNDED");
    expect(await api.svc.db.refund.count({ where: { orderId: o.orderId } })).toBe(1);

    const tooMuch = await owner.post(path, { amountMinor: o.totalMinor, reason: "Too much" }, idem());
    expect(tooMuch.status).toBe(400);

    const rest = await owner.post(path, { amountMinor: o.totalMinor - 500, reason: "Rest" }, idem());
    expect(rest.status).toBe(200);
    expect((await o.c.get(o.track)).body.paymentStatus).toBe("REFUNDED");
  });
});
