import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buyer, firstPickupSlot, idem, ownerClient, startApi, type Client } from "./helpers";

let api: Awaited<ReturnType<typeof startApi>>;
let builder: { options: { key: string; group: string; priceMinor: number; perTierMinor: number }[]; settings: { inscriptionMaxLength: number; maxToppings: number }; product: { id: string; basePriceMinor: number } };
beforeAll(async () => {
  api = await startApi();
  builder = (await api.visitor().get("/api/v1/builder")).body;
});
afterAll(async () => {
  await api?.close();
});

const design = (over: Record<string, unknown> = {}) => ({
  shape: "shape-round",
  size: "size-20",
  tiers: 1,
  sponge: "sponge-vanilla",
  filling: "fill-ganache",
  frosting: "frost-buttercream",
  color: "color-ivory",
  decorColor: "decor-gold",
  topping: [],
  fruit: [],
  chocolate: [],
  candles: "candles-none",
  occasion: "occ-birthday",
  packaging: "pack-standard",
  inscription: "",
  instructions: "",
  ...over,
});
/** What an option adds to a cake of this many tiers (all demo extras are flat or per tier). */
const price = (key: string, tiers = 1) => {
  const o = builder.options.find((x) => x.key === key)!;
  return o.priceMinor + o.perTierMinor * tiers;
};
const quote = (c: Client, config: Record<string, unknown>) => c.post("/api/v1/builder/quote", { config });

describe("cake builder prices", () => {
  it("prices a design on the server, line by line", async () => {
    const c = api.visitor();
    const plain = await quote(c, design());
    expect(plain.status).toBe(200);
    expect(plain.body.quote.ok).toBe(true);
    const lines = plain.body.quote.lines as { amountMinor: number }[];
    expect(lines.reduce((s, l) => s + l.amountMinor, 0)).toBe(plain.body.quote.totalMinor);
    expect(plain.body.preview).toBeTruthy();

    const withMacarons = await quote(c, design({ topping: ["top-macarons"] }));
    expect(withMacarons.body.quote.totalMinor - plain.body.quote.totalMinor).toBe(price("top-macarons", 1));
    // Macarons are priced per tier: on a two-tier cake they add twice as much.
    const twoTiers = { tiers: 2, size: "size-26" };
    const twoPlain = (await quote(c, design(twoTiers))).body.quote.totalMinor;
    const twoMacarons = (await quote(c, design({ ...twoTiers, topping: ["top-macarons"] }))).body.quote.totalMinor;
    expect(twoMacarons - twoPlain).toBe(price("top-macarons", 2));
  });

  it("refuses designs that cannot be made, and says why", async () => {
    const c = api.visitor();
    const codes = async (over: Record<string, unknown>) => {
      const r = await quote(c, design(over));
      expect(r.body.quote.ok).toBe(false);
      return (r.body.quote.errors as { code: string }[]).map((e) => e.code);
    };
    expect(await codes({ shape: "shape-heart", tiers: 2, size: "size-26" })).toContain("tiers_out_of_range");
    expect(await codes({ tiers: 5 })).toContain("tiers_out_of_range");
    expect(await codes({ frosting: "frost-mirror", chocolate: ["choc-drip"] })).toContain("incompatible");
    expect(await codes({ sponge: "sponge-made-up" })).toContain("unknown_option");
    expect(await codes({ sponge: "fill-ganache" })).toContain("wrong_group");
    expect(await codes({ topping: ["top-macarons", "top-gold-leaf", "top-meringue", "top-sail", "top-flowers"] })).toContain("too_many");
    expect(await codes({ inscription: "x".repeat(builder.settings.inscriptionMaxLength + 1) })).toContain("inscription_too_long");
  });
});

describe("custom cake orders", () => {
  async function orderCake(tag: string) {
    const c = api.visitor();
    const noDesign = await c.post("/api/v1/cart/items", { productId: builder.product.id, quantity: 1, options: {} });
    expect(noDesign.status).toBe(400);
    expect(noDesign.body.error.code).toBe("cake_required");
    const broken = await c.post("/api/v1/cart/items", { productId: builder.product.id, quantity: 1, options: {}, cake: design({ sponge: "sponge-made-up" }) });
    expect(broken.status).toBe(400);

    const config = design({ inscription: "Happy birthday", topping: ["top-macarons"] });
    const q = (await quote(c, config)).body.quote;
    const added = await c.post("/api/v1/cart/items", { productId: builder.product.id, quantity: 1, options: {}, cake: config, unitPriceMinor: 1 });
    expect(added.status).toBe(201);
    const line = added.body.lines[0];
    expect(line.unitPriceMinor).toBe(builder.product.basePriceMinor + q.totalMinor);

    const when = await firstPickupSlot(c);
    const leadDays = (Date.parse(when.date) - Date.now()) / 86_400_000;
    expect(leadDays).toBeGreaterThanOrEqual(1);
    const placed = await c.post("/api/v1/checkout", { ...buyer(tag), fulfillment: "PICKUP", ...when }, idem());
    expect(placed.status).toBe(201);
    const paymentId = String(placed.body.redirectUrl).split("/sandbox-pay/")[1]!;
    await c.post(`/api/v1/payments/sandbox/${paymentId}/complete`, { outcome: "succeeded" });
    return { c, id: placed.body.orderId as string, track: `/api/v1/orders/${placed.body.number}?t=${placed.body.trackingToken}`, total: placed.body.totalMinor as number };
  }

  it("waits for the pastry chef's approval before it goes into production", async () => {
    const o = await orderCake("cake-ok");
    expect((await o.c.get(o.track)).body.status).toBe("AWAITING_APPROVAL");
    const owner = await ownerClient(api);
    const early = await owner.post(`/api/v1/admin/orders/${o.id}/status`, { status: "CONFIRMED" });
    expect(early.status).toBe(409);
    expect(early.body.error.code).toBe("needs_approval");

    const ok = await owner.post(`/api/v1/admin/orders/${o.id}/design`, { decision: "APPROVED", note: "" });
    expect(ok.status).toBe(200);
    expect((await o.c.get(o.track)).body.status).toBe("CONFIRMED");
  });

  it("refunds the customer in full when the design is rejected", async () => {
    const o = await orderCake("cake-no");
    const owner = await ownerClient(api);
    const r = await owner.post(`/api/v1/admin/orders/${o.id}/design`, { decision: "REJECTED", note: "Too tall for this size" });
    expect(r.status).toBe(200);
    const after = (await o.c.get(o.track)).body;
    expect(after.paymentStatus).toBe("REFUNDED");
    const refunds = await api.svc.db.refund.findMany({ where: { orderId: o.id } });
    expect(refunds.reduce((s, x) => s + x.amountMinor, 0)).toBe(o.total);
  });
});
