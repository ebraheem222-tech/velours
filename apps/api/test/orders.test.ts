import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addDays, zonedParts } from "@velours/shared";
import { usedUnits } from "../src/modules/checkout/capacity";
import { signSandbox } from "../src/modules/payments/sandbox";
import { ownerClient, placeTestOrder, simpleProduct, startApi, type Client } from "./helpers";

let api: Awaited<ReturnType<typeof startApi>>;
let owner: Client;
beforeAll(async () => {
  api = await startApi();
  owner = await ownerClient(api);
});
afterAll(async () => {
  await api?.close();
});

const move = (id: string, status: string) => owner.post(`/api/v1/admin/orders/${id}/status`, { status });

describe("order stages", () => {
  it("moves a paid order from the kitchen to the customer, and tells the customer", async () => {
    const o = await placeTestOrder(api, "stages");
    await o.c.post(`/api/v1/payments/sandbox/${o.paymentId}/complete`, { outcome: "succeeded" });
    const start = (await o.c.get(o.track)).body;
    expect(["PAID", "CONFIRMED"]).toContain(start.status);
    if (start.status === "PAID") expect((await move(o.orderId, "CONFIRMED")).status).toBe(200);

    for (const s of ["IN_PRODUCTION", "READY", "PICKED_UP"]) {
      const r = await move(o.orderId, s);
      expect(r.status, s).toBe(200);
    }
    const done = (await o.c.get(o.track)).body;
    expect(done.status).toBe("PICKED_UP");
    expect(done.events.map((e: { type: string }) => e.type)).toContain("status");

    const mails = await api.svc.db.outboxMessage.findMany({ where: { template: "order_status", payload: { path: ["number"], equals: o.number } } });
    expect(mails.length).toBeGreaterThanOrEqual(2);

    // A finished order cannot go back into the kitchen.
    const back = await move(o.orderId, "IN_PRODUCTION");
    expect(back.status).toBe(409);
    expect(back.body.error.code).toBe("bad_transition");
  });

  it("does not let an unpaid order skip payment", async () => {
    const o = await placeTestOrder(api, "skip");
    const r = await move(o.orderId, "CONFIRMED");
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe("bad_transition");
  });
});

describe("another day", () => {
  it("plans the baking anew, the day before but never on a day that is over", async () => {
    const o = await placeTestOrder(api, "move");
    await o.c.post(`/api/v1/payments/sandbox/${o.paymentId}/complete`, { outcome: "succeeded" });
    await api.svc.db.orderItem.updateMany({ where: { orderId: o.orderId }, data: { capacityUnits: 4 } });
    const { day, slotKey } = await api.svc.db.order.findUniqueOrThrow({ where: { id: o.orderId } });
    const to = async (date: string) => {
      const r = await owner.post(`/api/v1/admin/orders/${o.orderId}/reschedule`, { date, slot: slotKey, overCapacity: true, notify: false });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      const tasks = await api.svc.db.productionTask.findMany({ where: { orderId: o.orderId } });
      const of = (stage: string) => [...new Set(tasks.filter((t) => t.stage === stage).map((t) => t.day))];
      return { bake: of("BAKE"), pack: of("PACK") };
    };
    const later = addDays(day, 7);
    expect(await to(later)).toEqual({ bake: [addDays(later, -1)], pack: [later] });
    const today = zonedParts(new Date(), "Asia/Jerusalem").day;
    expect(await to(today)).toEqual({ bake: [today], pack: [today] });
    expect(await to(later)).toEqual({ bake: [addDays(later, -1)], pack: [later] });
  });
});

describe("stock and kitchen space", () => {
  it("holds stock and kitchen space for an order, and gives both back when it is cancelled", async () => {
    const probe = await simpleProduct(api.visitor());
    const row = probe.variantId
      ? { variant: await api.svc.db.productVariant.findUniqueOrThrow({ where: { id: probe.variantId } }) }
      : { product: await api.svc.db.product.findUniqueOrThrow({ where: { id: probe.id } }) };
    const setStock = (qty: number | null) =>
      row.variant
        ? api.svc.db.productVariant.update({ where: { id: row.variant.id }, data: { stockQty: qty } })
        : api.svc.db.product.update({ where: { id: probe.id }, data: { stockQty: qty } });
    const stock = async () =>
      row.variant
        ? (await api.svc.db.productVariant.findUniqueOrThrow({ where: { id: row.variant.id } })).stockQty
        : (await api.svc.db.product.findUniqueOrThrow({ where: { id: probe.id } })).stockQty;
    const mode = (await api.svc.db.product.findUniqueOrThrow({ where: { id: probe.id } })).stockMode;
    try {
      // Only ready-made ("stocked") items count stock; made-to-order ones are limited by kitchen space.
      await api.svc.db.product.update({ where: { id: probe.id }, data: { stockMode: "STOCKED" } });
      await setStock(3);
      const greedy = api.visitor();
      const tooMany = await greedy.post("/api/v1/cart/items", { productId: probe.id, variantId: probe.variantId, quantity: 4, options: {} });
      expect(tooMany.status).toBe(400);

      const o = await placeTestOrder(api, "stock", 2);
      expect(await stock()).toBe(1);
      const order = await api.svc.db.order.findUniqueOrThrow({ where: { id: o.orderId } });
      const heldBefore = await usedUnits(api.svc.db, order.day, api.svc.now());

      const cancel = await move(o.orderId, "CANCELLED");
      expect(cancel.status).toBe(200);
      expect(await stock()).toBe(3);
      const heldAfter = await usedUnits(api.svc.db, order.day, api.svc.now());
      expect(heldBefore - heldAfter).toBe(order.capacityUnits);
      expect((await o.c.get(o.track)).body.status).toBe("CANCELLED");
      // The payment link no longer works for a cancelled order.
      const pay = await o.c.post(`/api/v1/payments/sandbox/${o.paymentId}/complete`, { outcome: "succeeded" });
      expect(pay.status).toBe(409);
      expect(pay.body.error.code).toBe("payment_closed");
    } finally {
      await api.svc.db.product.update({ where: { id: probe.id }, data: { stockMode: mode } });
      await setStock(row.variant ? row.variant.stockQty : row.product!.stockQty);
    }
  });
});

describe("money that arrives too late", () => {
  it("refunds a payment the provider confirms after the order was cancelled", async () => {
    const o = await placeTestOrder(api, "late");
    expect((await move(o.orderId, "CANCELLED")).status).toBe(200);
    // A real provider's page may still have been open: its confirmation arrives anyway.
    const raw = JSON.stringify({ id: `evt_${crypto.randomUUID()}`, paymentId: o.paymentId, outcome: "succeeded", amountMinor: o.totalMinor, currency: "ILS" });
    const res = await fetch(`${api.base}/api/v1/payments/webhooks/sandbox`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-sandbox-signature": signSandbox(api.svc.env.appSecret, raw) },
      body: raw,
    });
    expect(res.status).toBe(200);
    const after = (await o.c.get(o.track)).body;
    expect(after.status).toBe("CANCELLED");
    expect(after.paymentStatus).toBe("REFUNDED");
    const refunds = await api.svc.db.refund.findMany({ where: { orderId: o.orderId } });
    expect(refunds.map((r) => [r.amountMinor, r.reason])).toEqual([[o.totalMinor, "Order was cancelled"]]);
  });
});
