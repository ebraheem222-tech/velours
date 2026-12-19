import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { percentOf } from "@velours/shared";
import { usedUnits } from "../src/modules/checkout/capacity";
import { buyer, firstPickupSlot, idem, ownerClient, simpleProduct, startApi, type Client } from "./helpers";

let api: Awaited<ReturnType<typeof startApi>>;
let owner: Client;
beforeAll(async () => {
  api = await startApi();
  owner = await ownerClient(api);
});
afterAll(async () => {
  await api?.close();
});

const uniq = () => crypto.randomUUID().replace(/-/g, "").slice(0, 6).toUpperCase();

async function bagWith(quantity: number) {
  const c = api.visitor();
  const p = await simpleProduct(c);
  const r = await c.post("/api/v1/cart/items", { productId: p.id, variantId: p.variantId, quantity, options: {} });
  expect(r.status).toBe(201);
  return { c, p, cart: r.body };
}

describe("discount codes", () => {
  it("takes a percentage off and refuses codes that do not apply", async () => {
    const code = `TEST${uniq()}`;
    const made = await owner.post("/api/v1/admin/coupons", { code, kind: "PERCENT", value: 10 });
    expect(made.status).toBe(201);

    const { c, cart } = await bagWith(2);
    const applied = await c.post("/api/v1/cart/coupon", { code: code.toLowerCase() });
    expect(applied.status).toBe(200);
    const after = await c.get("/api/v1/cart");
    expect(after.body.coupon.code).toBe(code);
    const base = cart.subtotalMinor - cart.promotionMinor;
    expect(after.body.coupon.discountMinor).toBe(percentOf(base, 10));
    expect(after.body.totalMinor).toBe(base - after.body.coupon.discountMinor);

    const unknown = await c.post("/api/v1/cart/coupon", { code: "NOSUCHCODE" });
    expect(unknown.status).toBeGreaterThanOrEqual(400);
  });

  it("respects a minimum order and a one-time use limit", async () => {
    const big = `MIN${uniq()}`;
    await owner.post("/api/v1/admin/coupons", { code: big, kind: "FIXED", value: 1000, minSubtotalMinor: 10_000_000 });
    const { c } = await bagWith(1);
    const r = await c.post("/api/v1/cart/coupon", { code: big });
    expect(r.status).toBeGreaterThanOrEqual(400);

    const once = `ONCE${uniq()}`;
    await owner.post("/api/v1/admin/coupons", { code: once, kind: "FIXED", value: 500, usageLimit: 1 });
    const first = await bagWith(1);
    expect((await first.c.post("/api/v1/cart/coupon", { code: once })).status).toBe(200);
    const placed = await first.c.post("/api/v1/checkout", { ...buyer(`once1-${uniq()}`), fulfillment: "PICKUP", ...(await firstPickupSlot(first.c)) }, idem());
    expect(placed.status).toBe(201);
    const second = await bagWith(1);
    expect((await second.c.post("/api/v1/cart/coupon", { code: once })).status).toBeGreaterThanOrEqual(400);
  });
});

describe("gift cards", () => {
  it("pays part of an order and takes that amount off the card's balance", async () => {
    const issued = await owner.post("/api/v1/admin/gift-cards", { amountMinor: 5000, locale: "en" }, idem());
    expect(issued.status).toBe(201);
    expect(issued.body.code).toMatch(/^[A-Z0-9]{4}(-[A-Z0-9]{4}){3}$/);

    const { c, cart } = await bagWith(1);
    const used = await c.post("/api/v1/cart/gift-cards", { code: issued.body.code });
    expect(used.status).toBe(200);
    const priced = await c.get("/api/v1/cart");
    const applied = Math.min(5000, cart.totalMinor);
    expect(priced.body.giftCardMinor).toBe(applied);
    expect(priced.body.totalMinor).toBe(cart.totalMinor - applied);

    const placed = await c.post("/api/v1/checkout", { ...buyer(`gift-${uniq()}`), fulfillment: "PICKUP", ...(await firstPickupSlot(c)) }, idem());
    expect(placed.status).toBe(201);
    expect(placed.body.totalMinor).toBe(cart.totalMinor - applied);
    const card = await api.svc.db.giftCard.findUniqueOrThrow({ where: { id: issued.body.id } });
    expect(card.balanceMinor).toBe(5000 - applied);
  });

  it("refuses a code that does not exist, or a card that was switched off", async () => {
    const { c } = await bagWith(1);
    expect((await c.post("/api/v1/cart/gift-cards", { code: "AAAA-BBBB-CCCC-DDDD" })).status).toBeGreaterThanOrEqual(400);
    const issued = await owner.post("/api/v1/admin/gift-cards", { amountMinor: 1000 }, idem());
    await owner.post(`/api/v1/admin/gift-cards/${issued.body.id}/adjust`, { amountMinor: 0, isActive: false, note: "Test switch-off" });
    expect((await c.post("/api/v1/cart/gift-cards", { code: issued.body.code })).status).toBeGreaterThanOrEqual(400);
  });
});

describe("delivery", () => {
  it("charges the area's fee, free above its threshold, and refuses cities outside the areas", async () => {
    const { c, cart } = await bagWith(1);
    const options = await c.get("/api/v1/checkout/options");
    const haifa = options.body.zones.find((z: { cities: string[] }) => z.cities.includes("haifa"));
    const priced = await c.get(`/api/v1/cart?fulfillment=DELIVERY&zoneId=${haifa.id}`);
    const subtotal = cart.subtotalMinor - cart.promotionMinor;
    const expected = haifa.freeOverMinor !== null && subtotal >= haifa.freeOverMinor ? 0 : haifa.feeMinor;
    expect(priced.body.deliveryFeeMinor).toBe(expected);

    const slot = await c.get("/api/v1/checkout/availability?fulfillment=DELIVERY&zoneId=" + haifa.id);
    const day = slot.body.days.find((d: { open: boolean }) => d.open);
    const address = { recipient: "Test Buyer", phone: "050-1234567", city: "Eilat", street: "Test street 1" };
    const far = await c.post("/api/v1/checkout", { ...buyer(`far-${uniq()}`), fulfillment: "DELIVERY", date: day.day, slot: day.slots[0].key, address }, idem());
    expect(far.status).toBe(400);
    expect(far.body.error.code).toBe("no_delivery_zone");
  });
});

describe("kitchen capacity", () => {
  it("closes a day for orders, and never sells the last place twice", async () => {
    const probe = await bagWith(1);
    const when = await firstPickupSlot(probe.c);
    const dayPath = `/api/v1/admin/days/${when.date}`;
    try {
      const closed = await owner.put(dayPath, { isClosed: true, capacityUnits: null });
      expect(closed.status).toBe(200);
      const avail = await probe.c.get("/api/v1/checkout/availability?fulfillment=PICKUP&days=35");
      expect(avail.body.days.find((d: { day: string }) => d.day === when.date).open).toBe(false);
      const refused = await probe.c.post("/api/v1/checkout", { ...buyer(`closed-${uniq()}`), fulfillment: "PICKUP", ...when }, idem());
      expect(refused.status).toBe(409);
      expect(refused.body.error.code).toBe("day_closed");

      // Room for exactly one more order of this size; two shoppers press "Pay" at the same moment.
      // Against a real PostgreSQL (CI) both checkouts truly overlap and the day lock decides;
      // against the in-memory PGlite they take turns on its single connection.
      const used = await usedUnits(api.svc.db, when.date, api.svc.now());
      const a = await bagWith(1);
      const b = await bagWith(1);
      const units = a.cart.capacityUnits;
      await owner.put(dayPath, { isClosed: false, capacityUnits: used + units });
      const [ra, rb] = await Promise.all([
        a.c.post("/api/v1/checkout", { ...buyer(`race-a-${uniq()}`), fulfillment: "PICKUP", ...when }, idem()),
        b.c.post("/api/v1/checkout", { ...buyer(`race-b-${uniq()}`), fulfillment: "PICKUP", ...when }, idem()),
      ]);
      const codes = [ra.status, rb.status].sort();
      expect(codes).toEqual([201, 409]);
      expect([ra, rb].find((r) => r.status === 409)!.body.error.code).toBe("capacity_full");
    } finally {
      await owner.del(dayPath);
    }
  });
});
