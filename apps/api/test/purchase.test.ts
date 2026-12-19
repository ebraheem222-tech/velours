import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buyer, firstPickupSlot, idem, ownerClient, simpleProduct, startApi } from "./helpers";

let api: Awaited<ReturnType<typeof startApi>>;
beforeAll(async () => {
  api = await startApi();
});
afterAll(async () => {
  await api?.close();
});

describe("guest purchase, start to finish", () => {
  it("adds to the bag, prices on the server, takes a test payment and confirms the order", async () => {
    const c = api.visitor();
    const p = await simpleProduct(c);

    // A price sent by the browser is ignored: the server prices every line itself.
    const add = await c.post("/api/v1/cart/items", { productId: p.id, variantId: p.variantId, quantity: 2, options: {}, priceMinor: 1, unitPriceMinor: 1 });
    expect(add.status).toBe(201);
    const line = add.body.lines.find((l: { productId: string }) => l.productId === p.id);
    expect(line.unitPriceMinor).toBe(p.unitMinor);
    expect(line.lineTotalMinor).toBe(p.unitMinor * 2);
    expect(add.body.subtotalMinor).toBe(p.unitMinor * 2);
    expect(add.body.totalMinor).toBe(add.body.subtotalMinor - add.body.promotionMinor);

    const summary = await c.get("/api/v1/cart/summary");
    expect(summary.body.count).toBe(2);

    // Checkout needs an Idempotency-Key, so a double click never places two orders.
    const when = await firstPickupSlot(c);
    const input = { ...buyer("one"), fulfillment: "PICKUP", ...when };
    const noKey = await c.post("/api/v1/checkout", input);
    expect(noKey.status).toBe(400);
    expect(noKey.body.error.code).toBe("idempotency_key_required");

    const key = idem();
    const placed = await c.post("/api/v1/checkout", input, key);
    expect(placed.status).toBe(201);
    expect(placed.body.number).toMatch(/^VL-/);
    expect(placed.body.totalMinor).toBe(add.body.totalMinor);
    expect(placed.body.redirectUrl).toMatch(/\/sandbox-pay\//);

    const again = await c.post("/api/v1/checkout", input, key);
    expect(again.status).toBe(201);
    expect(again.body.number).toBe(placed.body.number);
    const changed = await c.post("/api/v1/checkout", { ...input, notes: "different" }, key);
    expect(changed.status).toBe(409);
    expect(changed.body.error.code).toBe("idempotency_mismatch");

    const track = `/api/v1/orders/${placed.body.number}?t=${placed.body.trackingToken}`;
    const pending = await c.get(track);
    expect(pending.body.status).toBe("PENDING_PAYMENT");

    // The test payment page approves; the result comes back through the signed webhook path.
    const paymentId = placed.body.redirectUrl.split("/sandbox-pay/")[1];
    const paid = await c.post(`/api/v1/payments/sandbox/${paymentId}/complete`, { outcome: "succeeded" });
    expect(paid.status).toBe(200);
    expect(paid.body.redirectUrl).toContain("paid=1");

    const after = await c.get(track);
    expect(after.body.paymentStatus).toBe("PAID");
    expect(["PAID", "CONFIRMED"]).toContain(after.body.status);
    expect(after.body.totalMinor).toBe(placed.body.totalMinor);

    // Paying twice for the same test payment is refused.
    const twice = await c.post(`/api/v1/payments/sandbox/${paymentId}/complete`, { outcome: "succeeded" });
    expect(twice.status).toBe(409);

    // The bag is empty and a confirmation email waits in the outbox.
    expect((await c.get("/api/v1/cart/summary")).body.count).toBe(0);
    const mail = await api.svc.db.outboxMessage.findMany({ where: { to: input.email } });
    expect(mail.length).toBeGreaterThan(0);

    // The owner sees it in the admin.
    const owner = await ownerClient(api);
    const list = await owner.get(`/api/v1/admin/orders?q=${placed.body.number}`);
    expect(list.status).toBe(200);
    expect(JSON.stringify(list.body)).toContain(placed.body.number);
  });

  it("does not show a stranger the full order without the secret link", async () => {
    const c = api.visitor();
    const p = await simpleProduct(c);
    await c.post("/api/v1/cart/items", { productId: p.id, variantId: p.variantId, quantity: 1, options: {} });
    const when = await firstPickupSlot(c);
    const input = { ...buyer("privacy"), fulfillment: "PICKUP", ...when, phone: "052-7654321" };
    const placed = await c.post("/api/v1/checkout", input, idem());
    expect(placed.status).toBe(201);

    const stranger = api.visitor();
    const noToken = await stranger.get(`/api/v1/orders/${placed.body.number}`);
    expect(noToken.status).toBe(404);
    const wrongToken = await stranger.get(`/api/v1/orders/${placed.body.number}?t=not-the-token`);
    expect(wrongToken.status).toBe(404);
    const byEmail = await stranger.post("/api/v1/orders/track", { number: placed.body.number, email: input.email });
    expect(byEmail.status).toBe(200);
    expect(JSON.stringify(byEmail.body)).not.toContain("7654321");
  });

  it("refuses an empty bag, a missing address for delivery and unaccepted terms", async () => {
    const c = api.visitor();
    const empty = await c.post("/api/v1/checkout", { ...buyer("empty"), fulfillment: "PICKUP", date: "2030-01-01", slot: "x" }, idem());
    expect(empty.status).toBeGreaterThanOrEqual(400);

    const noAddress = await c.post("/api/v1/checkout", { ...buyer("addr"), fulfillment: "DELIVERY", date: "2030-01-01", slot: "x" }, idem());
    expect(noAddress.status).toBe(400);
    expect(JSON.stringify(noAddress.body)).toContain("address");

    const noTerms = await c.post("/api/v1/checkout", { ...buyer("terms"), acceptTerms: false, fulfillment: "PICKUP", date: "2030-01-01", slot: "x" }, idem());
    expect(noTerms.status).toBe(400);
  });

  it("rejects a product that does not exist or a quantity above the limit", async () => {
    const c = api.visitor();
    const missing = await c.post("/api/v1/cart/items", { productId: "nope", quantity: 1, options: {} });
    expect(missing.status).toBe(404);
    const p = await simpleProduct(c);
    const tooMany = await c.post("/api/v1/cart/items", { productId: p.id, quantity: 51, options: {} });
    expect(tooMany.status).toBe(400);
  });
});
