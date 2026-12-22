import type { Request } from "express";
import {
  canTransition,
  ORDER_STATUS_NAMES,
  hoursUntil,
  weekdayOf,
  zonedParts,
  addDays,
  pickText,
  type CheckoutInput,
  type LocalizedText,
  type OrderStatus,
} from "@velours/shared";
import type { Services } from "../../lib/context";
import { friendlyCode, randomToken, sha256 } from "../../lib/crypto";
import { Prisma, type Tx } from "../../lib/db";
import { badRequest, conflict, HttpError, notFound } from "../../lib/errors";
import { getSetting } from "../../lib/settings";
import { audit } from "../../lib/audit";
import { priceItems, type CartTotals } from "../cart/pricing";
import { capacityFor, ordersInSlot, usedUnits } from "../checkout/capacity";
import { queueMessage } from "../notifications/outbox";
import type { WebhookResult } from "../payments/types";

export const ORDER_INCLUDE = { items: true, payments: true, events: { orderBy: { createdAt: "asc" as const } }, refunds: true } as const;

export async function findCart(svc: Services, req: Request) {
  const where = req.ctx.customer ? { userId: req.ctx.customer.id } : req.ctx.guestToken ? { token: req.ctx.guestToken } : null;
  if (!where) return null;
  return svc.db.cart.findFirst({ where, include: { items: { orderBy: { createdAt: "asc" } } } });
}

function trackingUrl(svc: Services, locale: string, number: string, token: string) {
  return `${svc.env.PUBLIC_WEB_URL}/${locale}/track/${number}?t=${token}`;
}

export interface PlacedOrder {
  orderId: string;
  number: string;
  trackingToken: string;
  totalMinor: number;
  redirectUrl: string | null;
  paymentError: string | null;
}

export async function placeOrder(svc: Services, req: Request, input: CheckoutInput, idempotencyKey: string): Promise<PlacedOrder> {
  const db = svc.db;
  const now = svc.now();
  const [store, checkout, hours] = await Promise.all([getSetting(db, "store"), getSetting(db, "checkout"), getSetting(db, "hours")]);
  if (!req.ctx.customer && !checkout.guestCheckout) throw new HttpError(401, "sign_in_required", "Sign in to place an order");
  if (input.fulfillment === "DELIVERY" && !checkout.deliveryEnabled) throw badRequest("delivery_off", "Delivery is not available");
  if (input.fulfillment === "PICKUP" && !checkout.pickupEnabled) throw badRequest("pickup_off", "Pickup is not available");

  const cart = await findCart(svc, req);
  if (!cart || cart.items.length === 0) throw badRequest("cart_empty", "Your bag is empty");

  let zone: Awaited<ReturnType<typeof db.deliveryZone.findFirst>> = null;
  if (input.fulfillment === "DELIVERY") {
    const city = input.address!.city.trim().toLowerCase();
    const zones = await db.deliveryZone.findMany({ where: { isActive: true } });
    zone = zones.find((z) => z.cities.some((c) => c.trim().toLowerCase() === city)) ?? null;
    if (!zone) throw badRequest("no_delivery_zone", "We do not deliver to this city yet");
  }

  const totals = await priceItems(svc, db, cart.items, {
    zoneId: zone?.id,
    fulfillment: input.fulfillment,
    couponCode: cart.couponCode,
    giftCardCodes: cart.giftCardCodes,
    email: input.email,
  });
  if (totals.hasProblems) throw conflict("cart_has_problems", "Some items in your bag need attention");
  if (totals.couponError) throw conflict("coupon_invalid", "The discount code can no longer be used", { reason: totals.couponError });
  if (totals.giftCardErrors.length > 0) throw conflict("gift_card_invalid", "A gift card can no longer be used");
  const goods = totals.subtotalMinor - totals.promotionMinor - (totals.coupon?.discountMinor ?? 0);
  if (goods < checkout.minOrderMinor || (zone && goods < zone.minOrderMinor)) {
    throw badRequest("below_minimum", "The order is below the minimum amount");
  }

  const adapter = totals.totalMinor > 0 ? svc.payments.get(input.paymentProvider) : undefined;
  if (totals.totalMinor > 0 && (!adapter || !adapter.configured)) {
    throw badRequest("payment_unavailable", "This payment method is not available");
  }

  // Day and time.
  const slot = await db.timeSlot.findUnique({ where: { key: input.slot } });
  const weekday = weekdayOf(input.date);
  if (!slot || !slot.isActive || !slot.weekdays.includes(weekday) || (slot.fulfillment !== "BOTH" && slot.fulfillment !== input.fulfillment)) {
    throw badRequest("slot_invalid", "Choose another time");
  }
  const today = zonedParts(now, store.timezone).day;
  if (input.date < today || input.date > addDays(today, hours.bookingWindowDays)) throw badRequest("date_invalid", "Choose another date");
  const leadHours = totals.leadTimeHours + (zone?.extraLeadHours ?? 0);
  if (hoursUntil(now, input.date, slot.start, store.timezone) < leadHours) {
    throw conflict("lead_time", "This date is too soon for the items in your bag", { leadHours });
  }

  const trackingToken = randomToken(18);
  const expiresAt = new Date(now.getTime() + checkout.pendingPaymentMinutes * 60_000);
  const paidUpFront = totals.totalMinor === 0;

  const order = await db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`capacity:${input.date}`}))`;
      const override = await tx.dayOverride.findUnique({ where: { day: input.date } });
      const cap = capacityFor(input.date, hours, override);
      if (cap.closed) throw conflict("day_closed", "We are closed on this date");
      const used = await usedUnits(tx, input.date, now);
      if (used + totals.capacityUnits > cap.units) throw conflict("capacity_full", "This date is fully booked");
      if (slot.maxOrders !== null && (await ordersInSlot(tx, input.date, slot.key, now)) >= slot.maxOrders) {
        throw conflict("slot_full", "This time is fully booked");
      }

      await reserveStock(tx, totals, now);

      if (totals.coupon) {
        const n = await tx.$executeRaw`UPDATE "Coupon" SET "usedCount" = "usedCount" + 1, "updatedAt" = NOW()
          WHERE "code" = ${totals.coupon.code} AND "isActive" = true AND ("usageLimit" IS NULL OR "usedCount" < "usageLimit")`;
        if (n === 0) throw conflict("coupon_invalid", "The discount code can no longer be used");
      }
      for (const g of totals.giftCards) {
        const n = await tx.$executeRaw`UPDATE "GiftCard" SET "balanceMinor" = "balanceMinor" - ${g.appliedMinor}, "updatedAt" = NOW()
          WHERE "codeHash" = ${sha256(g.code)} AND "isActive" = true AND "balanceMinor" >= ${g.appliedMinor}`;
        if (n === 0) throw conflict("gift_card_invalid", "A gift card balance changed. Please review your bag.");
      }

      const created = await tx.order.create({
        data: {
          number: `${store.orderNumberPrefix}-${friendlyCode(6)}`,
          userId: req.ctx.customer?.id ?? null,
          email: input.email,
          phone: input.phone,
          name: input.name,
          locale: input.locale,
          status: "PENDING_PAYMENT",
          fulfillment: input.fulfillment,
          day: input.date,
          slotKey: slot.key,
          slotLabel: slot.label as never,
          zoneId: zone?.id ?? null,
          address: input.fulfillment === "DELIVERY" ? (input.address as never) : undefined,
          currency: totals.currency,
          subtotalMinor: totals.subtotalMinor,
          discountMinor: totals.promotionMinor + (totals.coupon?.discountMinor ?? 0),
          deliveryFeeMinor: totals.deliveryFeeMinor,
          giftCardMinor: totals.giftCardMinor,
          taxMinor: totals.taxMinor,
          totalMinor: totals.totalMinor,
          couponCode: totals.coupon?.code ?? null,
          giftMessage: input.giftMessage || null,
          notes: input.notes || null,
          capacityUnits: totals.capacityUnits,
          requiresApproval: totals.requiresApproval,
          approvalStatus: totals.requiresApproval ? "PENDING" : null,
          trackingToken,
          idempotencyKey,
          paymentProvider: paidUpFront ? "gift_card" : input.paymentProvider,
          expiresAt,
          items: {
            create: totals.lines.map((l) => ({
              productId: l.productId,
              variantId: l.variantId,
              productType: l.type,
              slug: l.slug,
              name: l.name as never,
              variantName: (l.variantName ?? undefined) as never,
              options: l.options as never,
              inscription: l.inscription || null,
              cake: (l.cake ?? undefined) as never,
              quantity: l.quantity,
              unitPriceMinor: l.unitPriceMinor,
              lineTotalMinor: l.lineTotalMinor,
              capacityUnits: l.capacityUnits,
              allergens: l.allergens,
              imageKey: l.imageKey,
            })),
          },
          events: { create: { type: "created", message: "Order placed", visibleToCustomer: true } },
        },
      });

      if (totals.coupon) {
        const c = await tx.coupon.findUniqueOrThrow({ where: { code: totals.coupon.code } });
        await tx.couponRedemption.create({
          data: { couponId: c.id, orderId: created.id, email: input.email, amountMinor: totals.coupon.discountMinor },
        });
      }
      for (const g of totals.giftCards) {
        const card = await tx.giftCard.findUniqueOrThrow({ where: { codeHash: sha256(g.code) } });
        await tx.giftCardTransaction.create({
          data: { giftCardId: card.id, orderId: created.id, kind: "REDEEM", amountMinor: -g.appliedMinor },
        });
      }
      for (const l of totals.lines) {
        if (l.stockMode === "STOCKED") {
          await tx.inventoryMovement.create({
            data: { productId: l.productId, variantId: l.variantId, delta: -l.quantity, reason: "ORDER", orderId: created.id },
          });
        }
      }

      await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
      await tx.cart.update({ where: { id: cart.id }, data: { couponCode: null, giftCardCodes: [], preferredDay: null } });

      if (paidUpFront) {
        await markPaid(svc, tx, created.id, null);
      } else {
        await tx.payment.create({
          data: { orderId: created.id, provider: input.paymentProvider, amountMinor: totals.totalMinor, currency: totals.currency },
        });
      }
      return created;
    },
    { timeout: 20_000, maxWait: 15_000 },
  );

  if (paidUpFront) {
    return {
      orderId: order.id,
      number: order.number,
      trackingToken,
      totalMinor: 0,
      redirectUrl: `${svc.env.PUBLIC_WEB_URL}/${input.locale}/order/${order.number}?t=${trackingToken}`,
      paymentError: null,
    };
  }
  const started = await startPayment(svc, order.id);
  return {
    orderId: order.id,
    number: order.number,
    trackingToken,
    totalMinor: order.totalMinor,
    redirectUrl: started.redirectUrl,
    paymentError: started.error,
  };
}

async function reserveStock(tx: Tx, totals: CartTotals, _now: Date) {
  for (const l of totals.lines) {
    if (l.stockMode !== "STOCKED") continue;
    const variant = l.variantId ? await tx.productVariant.findUnique({ where: { id: l.variantId } }) : null;
    const n =
      variant && variant.stockQty !== null
        ? await tx.$executeRaw`UPDATE "ProductVariant" SET "stockQty" = "stockQty" - ${l.quantity} WHERE "id" = ${variant.id} AND "stockQty" >= ${l.quantity}`
        : await tx.$executeRaw`UPDATE "Product" SET "stockQty" = "stockQty" - ${l.quantity} WHERE "id" = ${l.productId} AND "stockQty" >= ${l.quantity}`;
    if (n === 0) throw conflict("out_of_stock", "An item just sold out", { productId: l.productId });
  }
}

/** Creates a payment session at the provider. Only one open payment per order at a time. */
export async function startPayment(svc: Services, orderId: string): Promise<{ redirectUrl: string | null; error: string | null }> {
  const order = await svc.db.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true, payments: true } });
  if (order.status !== "PENDING_PAYMENT") throw conflict("not_payable", "This order is not waiting for payment");
  if (order.expiresAt && order.expiresAt < svc.now()) throw conflict("order_expired", "The time to pay for this order has passed");
  if (order.payments.some((p) => p.status === "SUCCEEDED")) throw conflict("already_paid", "This order is already paid");
  const adapter = svc.payments.get(order.paymentProvider);
  if (!adapter || !adapter.configured) throw badRequest("payment_unavailable", "This payment method is not available");

  // Close earlier attempts so a second tab cannot pay twice through an old page.
  await svc.db.payment.updateMany({ where: { orderId, status: "CREATED", checkoutUrl: { not: null } }, data: { status: "CANCELLED" } });
  let payment = order.payments.find((p) => p.status === "CREATED" && !p.checkoutUrl);
  payment ??= await svc.db.payment.create({
    data: { orderId, provider: order.paymentProvider, amountMinor: order.totalMinor, currency: order.currency },
  });

  const base = `${svc.env.PUBLIC_WEB_URL}/${order.locale}`;
  try {
    const started = await adapter.createCheckout({
      paymentId: payment.id,
      orderNumber: order.number,
      amountMinor: order.totalMinor,
      currency: order.currency,
      locale: order.locale,
      customer: { name: order.name, email: order.email, phone: order.phone },
      items: order.items.map((i) => ({ name: pickText(i.name as LocalizedText, "en") || "Item", quantity: i.quantity, unitMinor: i.unitPriceMinor })),
      urls: {
        success: `${base}/order/${order.number}?t=${order.trackingToken}&paid=1`,
        cancel: `${base}/order/${order.number}?t=${order.trackingToken}&cancelled=1`,
        webhook: `${svc.env.API_PUBLIC_URL}/api/v1/payments/webhooks/${adapter.key}`,
      },
    });
    await svc.db.payment.update({ where: { id: payment.id }, data: { providerRef: started.providerRef, checkoutUrl: started.redirectUrl } });
    return { redirectUrl: started.redirectUrl, error: null };
  } catch (err) {
    svc.logger.warn({ err, orderId }, "payment start failed");
    await svc.db.payment.update({ where: { id: payment.id }, data: { status: "FAILED", failureReason: String((err as Error).message).slice(0, 300) } });
    return { redirectUrl: null, error: "payment_start_failed" };
  }
}

/** Marks an order paid and sets up everything that follows. Runs inside the payment transaction. */
async function markPaid(svc: Services, tx: Tx, orderId: string, paidAfterExpiry: boolean | null) {
  const order = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true } });
  const status: OrderStatus = order.requiresApproval ? "AWAITING_APPROVAL" : "CONFIRMED";
  const now = svc.now();
  await tx.order.update({
    where: { id: orderId },
    data: { status, paymentStatus: "PAID", paidAt: now, confirmedAt: status === "CONFIRMED" ? now : null, expiresAt: null },
  });
  await tx.orderEvent.create({ data: { orderId, type: "paid", message: "Payment received", visibleToCustomer: true } });
  if (paidAfterExpiry) {
    // For the team only: the day's capacity was released when the payment window closed.
    await tx.orderEvent.create({ data: { orderId, type: "note", message: "Paid after the payment window closed: check the day's capacity" } });
  }
  await createProductionTasks(tx, order, zonedParts(now, (await getSetting(tx, "store")).timezone).day);
  for (const i of order.items) {
    if (i.productId) await tx.product.updateMany({ where: { id: i.productId }, data: { salesCount: { increment: i.quantity } } });
  }
  const notify = await getSetting(tx, "notifications");
  const link = trackingUrl(svc, order.locale, order.number, order.trackingToken);
  const vars = {
    name: order.name,
    number: order.number,
    day: order.day,
    slot: order.slotLabel,
    total: { minor: order.totalMinor + order.giftCardMinor, currency: order.currency },
    link,
  };
  if (notify.customerEmails) await queueMessage(tx, { channel: "EMAIL", to: order.email, template: "order_received", locale: order.locale, payload: vars });
  if (notify.customerSms) await queueMessage(tx, { channel: "SMS", to: order.phone, template: "order_received", locale: order.locale, payload: vars });
  if (notify.newOrderAlert && notify.ownerEmail) {
    await queueMessage(tx, {
      channel: "EMAIL",
      to: notify.ownerEmail,
      template: "owner_new_order",
      locale: "en",
      payload: { ...vars, link: `${svc.env.PUBLIC_WEB_URL}/admin/orders/${order.id}` },
    });
  }
}

/** A big cake is baked the day before, unless that day is over already. Appetizers are made fresh. */
export function bakeDay(item: { productType: string; capacityUnits: number }, day: string, today: string): string {
  const big = item.productType === "CUSTOM_CAKE" || (item.productType !== "APPETIZER" && item.capacityUnits >= 3);
  const before = addDays(day, -1);
  return big && before >= today ? before : day;
}

async function createProductionTasks(tx: Tx, order: { id: string; day: string; fulfillment: string; items: { id: string; productType: string; capacityUnits: number; name: unknown; quantity: number }[] }, today: string) {
  const tasks: { orderId: string; orderItemId: string | null; day: string; stage: string; title: string }[] = [];
  for (const item of order.items) {
    const label = `${pickText(item.name as LocalizedText, "en") || "Item"} ×${item.quantity}`;
    tasks.push({ orderId: order.id, orderItemId: item.id, day: bakeDay(item, order.day, today), stage: "BAKE", title: label });
    if (item.productType === "CUSTOM_CAKE" || item.productType === "STANDARD") {
      tasks.push({ orderId: order.id, orderItemId: item.id, day: order.day, stage: "DECORATE", title: label });
    }
  }
  tasks.push({ orderId: order.id, orderItemId: null, day: order.day, stage: "PACK", title: "Pack the order" });
  if (order.fulfillment === "DELIVERY") tasks.push({ orderId: order.id, orderItemId: null, day: order.day, stage: "DELIVER", title: "Deliver" });
  await tx.productionTask.createMany({ data: tasks });
}

/**
 * Applies a verified webhook. The PaymentEvent unique key (provider + event id) makes each event
 * count once; the order row is locked while its status changes; amounts must match what was asked.
 */
export async function applyPaymentEvent(svc: Services, provider: string, result: Extract<WebhookResult, { kind: "event" }>) {
  try {
    await svc.db.paymentEvent.create({ data: { provider, eventId: result.eventId, type: result.type, payload: result.payload as never } });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") return { duplicate: true };
    throw err;
  }

  const payment = await svc.db.payment.findFirst({
    where: {
      provider,
      OR: [...(result.paymentId ? [{ id: result.paymentId }] : []), ...(result.providerRef ? [{ providerRef: result.providerRef }] : [])],
    },
  });
  if (!payment) {
    await svc.db.paymentEvent.update({
      where: { provider_eventId: { provider, eventId: result.eventId } },
      data: { error: "payment not found", processedAt: svc.now() },
    });
    return { duplicate: false, matched: false };
  }

  let autoRefund: { paymentId: string; amount: number; reason: string } | null = null;
  await svc.db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Order" WHERE "id" = ${payment.orderId} FOR UPDATE`;
    const order = await tx.order.findUniqueOrThrow({ where: { id: payment.orderId }, include: { payments: true } });
    const current = await tx.payment.findUniqueOrThrow({ where: { id: payment.id } });
    const meta = { ...(result.data ?? {}) };

    if (result.outcome === "succeeded") {
      if (current.status === "SUCCEEDED") return;
      if (
        (result.amountMinor !== undefined && result.amountMinor !== current.amountMinor) ||
        (result.currency !== undefined && result.currency !== current.currency)
      ) {
        await tx.orderEvent.create({
          data: { orderId: order.id, type: "payment_mismatch", message: `Paid ${result.amountMinor} ${result.currency}, expected ${current.amountMinor} ${current.currency}` },
        });
        await tx.payment.update({ where: { id: current.id }, data: { status: "FAILED", failureReason: "amount mismatch", providerRef: result.providerRef ?? current.providerRef } });
        return;
      }
      await tx.payment.update({
        where: { id: current.id },
        data: { status: "SUCCEEDED", providerRef: result.providerRef ?? current.providerRef, meta: meta as never },
      });
      const alreadyPaid = order.payments.some((p) => p.id !== current.id && p.status === "SUCCEEDED");
      if (alreadyPaid || order.paymentStatus === "PAID") {
        // A second successful payment for the same order: give it back automatically.
        await tx.orderEvent.create({ data: { orderId: order.id, type: "duplicate_payment", message: "A second payment arrived and is being refunded" } });
        autoRefund = { paymentId: current.id, amount: current.amountMinor, reason: "Duplicate payment" };
        return;
      }
      if (order.status === "CANCELLED") {
        // The provider's page was still open when the order was cancelled: never keep that money.
        await tx.orderEvent.create({
          data: { orderId: order.id, type: "late_payment", message: "A payment arrived after the order was cancelled and is being refunded", visibleToCustomer: true },
        });
        autoRefund = { paymentId: current.id, amount: current.amountMinor, reason: "Order was cancelled" };
        return;
      }
      if (order.status === "PENDING_PAYMENT" || order.status === "EXPIRED" || order.status === "PAYMENT_FAILED") {
        if (order.status === "EXPIRED") await tx.order.update({ where: { id: order.id }, data: { status: "PENDING_PAYMENT" } });
        await markPaid(svc, tx, order.id, order.status === "EXPIRED");
      }
      return;
    }

    if (result.outcome === "failed") {
      if (current.status === "SUCCEEDED") return;
      await tx.payment.update({ where: { id: current.id }, data: { status: "FAILED", failureReason: result.type } });
      if (order.status === "PENDING_PAYMENT") {
        await tx.order.update({ where: { id: order.id }, data: { paymentStatus: "FAILED" } });
        await tx.orderEvent.create({ data: { orderId: order.id, type: "payment_failed", message: "Payment was not completed", visibleToCustomer: true } });
        await queueMessage(tx, {
          channel: "EMAIL",
          to: order.email,
          template: "payment_failed",
          locale: order.locale,
          payload: {
            number: order.number,
            expires: order.expiresAt?.toISOString().slice(11, 16) ?? "",
            link: trackingUrl(svc, order.locale, order.number, order.trackingToken),
          },
        });
      }
    }
  });

  await svc.db.paymentEvent.update({
    where: { provider_eventId: { provider, eventId: result.eventId } },
    data: { processedAt: svc.now() },
  });
  const refund = autoRefund as { paymentId: string; amount: number; reason: string } | null;
  if (refund) {
    await refundPayment(svc, null, payment.orderId, refund.amount, refund.reason, `dup_${refund.paymentId}`, refund.paymentId).catch((err) =>
      svc.logger.error({ err, orderId: payment.orderId }, "automatic duplicate refund failed"),
    );
  }
  void svc.jobs.enqueue("outbox:flush", {}, { jobId: `flush-${Date.now() >> 12}` });
  return { duplicate: false, matched: true };
}

/** Unpaid orders past their window release capacity, stock, discount codes and gift card balances. */
export async function expireOrders(svc: Services) {
  const due = await svc.db.order.findMany({ where: { status: "PENDING_PAYMENT", expiresAt: { lt: svc.now() } }, select: { id: true }, take: 50 });
  for (const { id } of due) {
    await svc.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Order" WHERE "id" = ${id} FOR UPDATE`;
      const order = await tx.order.findUniqueOrThrow({ where: { id }, include: { items: true } });
      if (order.status !== "PENDING_PAYMENT" || !order.expiresAt || order.expiresAt >= svc.now()) return;
      await releaseHolds(tx, order);
      await tx.order.update({ where: { id }, data: { status: "EXPIRED" } });
      await tx.payment.updateMany({ where: { orderId: id, status: "CREATED" }, data: { status: "CANCELLED" } });
      await tx.orderEvent.create({ data: { orderId: id, type: "expired", message: "Not paid in time", visibleToCustomer: true } });
    });
  }
  return due.length;
}

async function releaseHolds(tx: Tx, order: { id: string; couponCode: string | null; items: { productId: string | null; variantId: string | null; quantity: number }[] }) {
  const moves = await tx.inventoryMovement.findMany({ where: { orderId: order.id, reason: "ORDER" } });
  for (const m of moves) {
    const variant = m.variantId ? await tx.productVariant.findUnique({ where: { id: m.variantId } }) : null;
    if (variant && variant.stockQty !== null) {
      await tx.productVariant.update({ where: { id: variant.id }, data: { stockQty: { increment: -m.delta } } });
    } else {
      await tx.product.update({ where: { id: m.productId }, data: { stockQty: { increment: -m.delta } } });
    }
    await tx.inventoryMovement.create({ data: { productId: m.productId, variantId: m.variantId, delta: -m.delta, reason: "CANCEL", orderId: order.id } });
  }
  if (order.couponCode) {
    const red = await tx.couponRedemption.findUnique({ where: { orderId: order.id } });
    if (red) {
      await tx.couponRedemption.delete({ where: { id: red.id } });
      await tx.coupon.update({ where: { id: red.couponId }, data: { usedCount: { decrement: 1 } } });
    }
  }
  const redeemed = await tx.giftCardTransaction.findMany({ where: { orderId: order.id, kind: "REDEEM" } });
  for (const r of redeemed) {
    await tx.giftCard.update({ where: { id: r.giftCardId }, data: { balanceMinor: { increment: -r.amountMinor } } });
    await tx.giftCardTransaction.create({ data: { giftCardId: r.giftCardId, orderId: order.id, kind: "RESTORE", amountMinor: -r.amountMinor } });
  }
}

/** Refunds money paid through a provider. The idempotency key stops a double click refunding twice. */
export async function refundPayment(
  svc: Services,
  req: Request | null,
  orderId: string,
  amountMinor: number,
  reason: string,
  idempotencyKey: string,
  paymentId?: string,
) {
  const existing = await svc.db.refund.findUnique({ where: { idempotencyKey } });
  if (existing) return existing;
  const order = await svc.db.order.findUnique({ where: { id: orderId }, include: { payments: true } });
  if (!order) throw notFound();
  const paid = order.payments.filter((p) => p.status === "SUCCEEDED");
  const payment = paymentId ? paid.find((p) => p.id === paymentId) : paid[0];
  if (!payment) throw conflict("nothing_to_refund", "This order has no card payment to refund");
  const paidTotal = paid.reduce((s, p) => s + p.amountMinor, 0);
  if (amountMinor <= 0 || amountMinor > paidTotal - order.refundedMinor) throw badRequest("refund_amount", "The refund is larger than what is left to refund");
  const adapter = svc.payments.get(payment.provider);
  if (!adapter) throw conflict("provider_off", "The payment provider for this order is not switched on");

  const refund = await svc.db.refund.create({
    data: { orderId, paymentId: payment.id, amountMinor, reason, idempotencyKey, createdById: req?.ctx.staff?.id ?? null },
  });
  const data = (payment.meta ?? {}) as Record<string, string>;
  const result = await adapter.refund(
    { id: payment.id, providerRef: payment.providerRef, amountMinor: payment.amountMinor, currency: payment.currency, data },
    amountMinor,
    idempotencyKey,
  );
  if (!result.ok) {
    return svc.db.refund.update({ where: { id: refund.id }, data: { status: "FAILED", error: result.message ?? "refused" } });
  }
  return svc.db.$transaction(async (tx) => {
    const done = await tx.refund.update({ where: { id: refund.id }, data: { status: "SUCCEEDED", providerRef: result.providerRef ?? null } });
    const updated = await tx.order.update({ where: { id: orderId }, data: { refundedMinor: { increment: amountMinor } } });
    const full = updated.refundedMinor >= paidTotal;
    await tx.order.update({ where: { id: orderId }, data: { paymentStatus: full ? "REFUNDED" : "PARTIALLY_REFUNDED" } });
    await tx.orderEvent.create({
      data: { orderId, type: "refund", message: `Refunded ${(amountMinor / 100).toFixed(2)} ${order.currency}: ${reason}`, actorId: req?.ctx.staff?.id, visibleToCustomer: true },
    });
    if (req) await audit(svc, req, { action: "order.refund", entity: "Order", entityId: orderId, summary: `${order.number}: ${reason}`, after: { number: order.number, amountMinor, currency: order.currency, reason } }, tx);
    return done;
  });
}

const CUSTOMER_VISIBLE: OrderStatus[] = ["CONFIRMED", "IN_PRODUCTION", "READY", "OUT_FOR_DELIVERY", "DELIVERED", "PICKED_UP", "CANCELLED"];

export async function changeStatus(svc: Services, req: Request, orderId: string, to: OrderStatus, note?: string) {
  const result = await svc.db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Order" WHERE "id" = ${orderId} FOR UPDATE`;
    const order = await tx.order.findUnique({ where: { id: orderId }, include: { items: true } });
    if (!order) throw notFound();
    if (!canTransition(order.status as OrderStatus, to)) {
      throw conflict("bad_transition", `An order that is ${order.status} cannot become ${to}`);
    }
    if (to === "CONFIRMED" && order.requiresApproval && order.approvalStatus !== "APPROVED") {
      throw conflict("needs_approval", "Approve the custom cake design first");
    }
    const now = svc.now();
    if (to === "CANCELLED" && order.status === "PENDING_PAYMENT") {
      await releaseHolds(tx, order);
      // Close the payment links that are still open, so the customer cannot pay a cancelled order.
      await tx.payment.updateMany({ where: { orderId, status: "CREATED" }, data: { status: "CANCELLED" } });
    }
    const updated = await tx.order.update({
      where: { id: orderId },
      data: {
        status: to,
        ...(to === "CONFIRMED" ? { confirmedAt: now } : {}),
        ...(to === "DELIVERED" || to === "PICKED_UP" ? { completedAt: now } : {}),
        ...(to === "CANCELLED" ? { cancelledAt: now } : {}),
        ...(to === "IN_PRODUCTION" ? { productionStatus: "BAKING" } : {}),
        ...(to === "READY" ? { productionStatus: "PACKED" } : {}),
      },
    });
    await tx.orderEvent.create({
      data: { orderId, type: "status", message: note ? `${to}: ${note}` : to, actorId: req.ctx.staff?.id, visibleToCustomer: CUSTOMER_VISIBLE.includes(to) },
    });
    if (CUSTOMER_VISIBLE.includes(to)) {
      await queueMessage(tx, {
        channel: "EMAIL",
        to: order.email,
        template: "order_status",
        locale: order.locale,
        payload: { number: order.number, status: ORDER_STATUS_NAMES[to], link: trackingUrl(svc, order.locale, order.number, order.trackingToken) },
      });
    }
    await audit(svc, req, { action: "order.status", entity: "Order", entityId: orderId, summary: `${order.number}: ${order.status} → ${to}`, before: { status: order.status }, after: { number: order.number, status: to } }, tx);
    return updated;
  });
  void svc.jobs.enqueue("outbox:flush");
  return result;
}

export async function decideDesign(
  svc: Services,
  req: Request,
  orderId: string,
  decision: "APPROVED" | "CHANGES_REQUESTED" | "REJECTED",
  note: string,
) {
  const order = await svc.db.order.findUnique({ where: { id: orderId } });
  if (!order) throw notFound();
  if (!order.requiresApproval || order.status !== "AWAITING_APPROVAL") throw conflict("no_decision_needed", "This order is not waiting for a design decision");
  const messages = {
    APPROVED: { en: "Your design is approved and goes into production.", ar: "تمت الموافقة على تصميمك وسيدخل التحضير.", he: "העיצוב שלך אושר ונכנס להכנה." },
    CHANGES_REQUESTED: { en: "Our pastry chef suggests a change to your design.", ar: "يقترح الشيف تعديلًا على تصميمك.", he: "הקונדיטור מציע שינוי בעיצוב שלך." },
    REJECTED: { en: "We cannot make this design. Your payment is being refunded in full.", ar: "لا نستطيع تنفيذ هذا التصميم. سيتم استرداد المبلغ كاملًا.", he: "לא נוכל להכין את העיצוב הזה. התשלום יוחזר במלואו." },
  };
  await svc.db.$transaction(async (tx) => {
    await tx.order.update({
      where: { id: orderId },
      data: {
        approvalStatus: decision,
        ...(decision === "APPROVED" ? { status: "CONFIRMED", confirmedAt: svc.now() } : {}),
        ...(decision === "REJECTED" ? { status: "CANCELLED", cancelledAt: svc.now() } : {}),
      },
    });
    await tx.orderEvent.create({
      data: { orderId, type: "design", message: `${decision}${note ? `: ${note}` : ""}`, actorId: req.ctx.staff?.id, visibleToCustomer: true },
    });
    await queueMessage(tx, {
      channel: "EMAIL",
      to: order.email,
      template: "design_decision",
      locale: order.locale,
      payload: { number: order.number, decision: messages[decision], note, link: trackingUrl(svc, order.locale, order.number, order.trackingToken) },
    });
    await audit(svc, req, { action: "order.design", entity: "Order", entityId: orderId, summary: `${order.number}: ${decision}`, after: { number: order.number, decision } }, tx);
  });
  if (decision === "REJECTED") {
    const paid = await svc.db.payment.aggregate({ where: { orderId, status: "SUCCEEDED" }, _sum: { amountMinor: true } });
    const amount = (paid._sum.amountMinor ?? 0) - order.refundedMinor;
    if (amount > 0) await refundPayment(svc, req, orderId, amount, "Design not accepted", `reject_${orderId}`);
  }
  void svc.jobs.enqueue("outbox:flush");
}

/** Public tracking view: order by number plus its secret token, or by number plus the email used. */
export async function findTrackable(svc: Services, number: string, token?: string, email?: string) {
  const order = await svc.db.order.findUnique({ where: { number: number.toUpperCase() }, include: ORDER_INCLUDE });
  if (!order) return null;
  const okToken = token && order.trackingToken.length === token.length && order.trackingToken === token;
  const okEmail = email && order.email.toLowerCase() === email.trim().toLowerCase();
  return okToken || okEmail ? order : null;
}

export function publicOrder(order: Awaited<ReturnType<typeof findTrackable>> & object, storage?: { publicUrl(key: string): string }) {
  return {
    id: order.id,
    number: order.number,
    status: order.status,
    paymentStatus: order.paymentStatus,
    approvalStatus: order.approvalStatus,
    fulfillment: order.fulfillment,
    day: order.day,
    slotLabel: order.slotLabel,
    address: order.address,
    name: order.name,
    email: order.email,
    phone: order.phone,
    currency: order.currency,
    subtotalMinor: order.subtotalMinor,
    discountMinor: order.discountMinor,
    deliveryFeeMinor: order.deliveryFeeMinor,
    giftCardMinor: order.giftCardMinor,
    taxMinor: order.taxMinor,
    totalMinor: order.totalMinor,
    refundedMinor: order.refundedMinor,
    giftMessage: order.giftMessage,
    createdAt: order.createdAt,
    expiresAt: order.status === "PENDING_PAYMENT" ? order.expiresAt : null,
    trackingToken: order.trackingToken,
    canPay: order.status === "PENDING_PAYMENT" && (!order.expiresAt || order.expiresAt > new Date()),
    items: order.items.map((i) => ({
      id: i.id,
      productId: i.productId,
      slug: i.slug,
      type: i.productType,
      name: i.name,
      variantName: i.variantName,
      options: i.options,
      inscription: i.inscription,
      cake: i.cake,
      quantity: i.quantity,
      unitPriceMinor: i.unitPriceMinor,
      lineTotalMinor: i.lineTotalMinor,
      allergens: i.allergens,
      imageUrl: i.imageKey && storage ? storage.publicUrl(i.imageKey) : null,
    })),
    events: order.events.filter((e) => e.visibleToCustomer).map((e) => ({ type: e.type, message: e.message, at: e.createdAt })),
  };
}
