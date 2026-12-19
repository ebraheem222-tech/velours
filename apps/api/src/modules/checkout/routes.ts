import type { Request } from "express";
import { Router } from "express";
import { z } from "zod";
import { checkoutSchema, dayKeySchema, emailSchema } from "@velours/shared";
import type { Services } from "../../lib/context";
import { notFound } from "../../lib/errors";
import { withIdempotency } from "../../lib/idempotency";
import { route } from "../../lib/http";
import { getSetting } from "../../lib/settings";
import { cartView } from "../cart/routes";
import { findCart } from "../orders/service";
import { findTrackable, ORDER_INCLUDE, placeOrder, publicOrder, startPayment } from "../orders/service";
import { subscribeNewsletter } from "../account/routes";
import { availability } from "./capacity";

/** Order view for someone who proved only the email address: no street address or phone number. */
function redacted(order: ReturnType<typeof publicOrder>) {
  const address = order.address as { city?: string } | null;
  return {
    ...order,
    address: address?.city ? { city: address.city } : null,
    phone: order.phone.replace(/.(?=.{3})/g, "•"),
    email: order.email.replace(/^(.).*(@.*)$/, "$1•••$2"),
    trackingToken: undefined,
    canPay: false,
  };
}

async function canSeeFully(req: Request, order: { userId: string | null }) {
  return Boolean(req.ctx.customer && order.userId === req.ctx.customer.id);
}

export function checkoutRoutes(svc: Services) {
  const r = Router();
  const db = svc.db;

  route(r, svc, { method: "get", path: "/api/v1/checkout/options", summary: "Delivery, pickup and payment choices", tags: ["Checkout"] }, async () => {
    const [checkout, hours, zones] = await Promise.all([
      getSetting(db, "checkout"),
      getSetting(db, "hours"),
      db.deliveryZone.findMany({ where: { isActive: true }, orderBy: { sortOrder: "asc" } }),
    ]);
    return {
      deliveryEnabled: checkout.deliveryEnabled,
      pickupEnabled: checkout.pickupEnabled,
      guestCheckout: checkout.guestCheckout,
      giftMessages: checkout.giftMessages,
      minOrderMinor: checkout.minOrderMinor,
      pendingPaymentMinutes: checkout.pendingPaymentMinutes,
      termsVersion: checkout.termsVersion,
      pickupAddress: hours.pickupAddress,
      zones: zones.map((z) => ({
        id: z.id,
        name: z.name,
        cities: z.cities,
        feeMinor: z.feeMinor,
        freeOverMinor: z.freeOverMinor,
        minOrderMinor: z.minOrderMinor,
        extraLeadHours: z.extraLeadHours,
      })),
      payments: svc.payments.available().map((p) => ({ key: p.key, label: p.label, test: p.key === "sandbox" })),
    };
  });

  route(
    r,
    svc,
    {
      method: "get",
      path: "/api/v1/checkout/availability",
      summary: "Open days and times for the current bag (lead time, capacity, closed days)",
      tags: ["Checkout"],
      limit: "quote",
      query: z.object({
        fulfillment: z.enum(["DELIVERY", "PICKUP"]).default("PICKUP"),
        zoneId: z.string().max(64).optional(),
        from: dayKeySchema.optional(),
        days: z.coerce.number().int().min(1).max(62).default(35),
      }),
    },
    async ({ req, query }) => {
      const cart = await cartView(svc, req, { fulfillment: query.fulfillment, zoneId: query.zoneId });
      const zone = query.zoneId ? await db.deliveryZone.findUnique({ where: { id: query.zoneId } }) : null;
      const leadHours = cart.leadTimeHours + (query.fulfillment === "DELIVERY" ? (zone?.extraLeadHours ?? 0) : 0);
      const days = await availability(svc, { units: cart.capacityUnits, leadHours, fulfillment: query.fulfillment, from: query.from, days: query.days });
      return { leadTimeHours: leadHours, capacityUnits: cart.capacityUnits, days };
    },
  );

  route(
    r,
    svc,
    {
      method: "post",
      path: "/api/v1/checkout",
      summary: "Place the order and start payment (send an Idempotency-Key header)",
      tags: ["Checkout"],
      limit: "checkout",
      body: checkoutSchema,
      status: 201,
    },
    async ({ req, body }) => {
      const placed = await withIdempotency(svc, req, "checkout", (key) => placeOrder(svc, req, body, key));
      if (body.marketingOptIn) await subscribeNewsletter(svc, body.email, body.locale, "checkout").catch(() => undefined);
      return placed;
    },
  );

  // ── Orders after checkout ──

  const numberParams = z.object({ number: z.string().trim().min(4).max(30) });

  route(
    r,
    svc,
    {
      method: "get",
      path: "/api/v1/orders/:number",
      summary: "Order status with the secret link from the confirmation email",
      tags: ["Orders"],
      limit: "tracking",
      params: numberParams,
      query: z.object({ t: z.string().max(60).optional() }),
    },
    async ({ req, params, query }) => {
      let order = query.t ? await findTrackable(svc, params.number, query.t) : null;
      if (!order && req.ctx.customer) {
        const own = await db.order.findFirst({ where: { number: params.number.toUpperCase(), userId: req.ctx.customer.id }, include: ORDER_INCLUDE });
        order = own;
      }
      if (!order) throw notFound("order_not_found", "We could not find this order");
      return publicOrder(order, svc.storage);
    },
  );

  route(
    r,
    svc,
    {
      method: "post",
      path: "/api/v1/orders/track",
      summary: "Find an order by its number and the email used",
      tags: ["Orders"],
      limit: "tracking",
      body: z.object({ number: z.string().trim().min(4).max(30), email: emailSchema }),
    },
    async ({ req, body }) => {
      const order = await findTrackable(svc, body.number, undefined, body.email);
      if (!order) throw notFound("order_not_found", "We could not find an order with this number and email");
      const view = publicOrder(order, svc.storage);
      return (await canSeeFully(req, order)) ? view : redacted(view);
    },
  );

  route(
    r,
    svc,
    {
      method: "post",
      path: "/api/v1/orders/:number/pay",
      summary: "Try the payment again for an unpaid order",
      tags: ["Orders"],
      limit: "checkout",
      params: numberParams,
      body: z.object({ t: z.string().max(60).optional() }),
    },
    async ({ req, params, body }) => {
      let order = body.t ? await findTrackable(svc, params.number, body.t) : null;
      if (!order && req.ctx.customer) {
        order = await db.order.findFirst({ where: { number: params.number.toUpperCase(), userId: req.ctx.customer.id }, include: ORDER_INCLUDE });
      }
      if (!order) throw notFound("order_not_found", "We could not find this order");
      return startPayment(svc, order.id);
    },
  );

  route(r, svc, { method: "get", path: "/api/v1/cart/summary", summary: "Bag item count for the header", tags: ["Cart"], limit: "cart" }, async ({ req }) => {
    const cart = await findCart(svc, req);
    return { count: cart?.items.reduce((s, i) => s + i.quantity, 0) ?? 0 };
  });

  return r;
}
