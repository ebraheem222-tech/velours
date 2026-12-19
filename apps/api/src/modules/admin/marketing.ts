import { Router } from "express";
import { z } from "zod";
import { couponCodeSchema, emailSchema, localizedText, nameSchema, requiredLocalizedText } from "@velours/shared";
import type { Services } from "../../lib/context";
import { audit } from "../../lib/audit";
import { friendlyCode, sha256 } from "../../lib/crypto";
import { badRequest, notFound } from "../../lib/errors";
import { describeRoute, idParams, ok, pageQuery, paginate, route } from "../../lib/http";
import { getSetting } from "../../lib/settings";
import { newsletterToken } from "../account/routes";
import { queueMessage } from "../notifications/outbox";

/**
 * Stores a product's average rating. Example reviews from the demo data exist once per language,
 * so only their English copy counts, and none count once the store leaves demo mode.
 */
export async function recomputeRating(svc: Services, productId: string, includeDemo?: boolean) {
  const demo = includeDemo ?? (await getSetting(svc.db, "store")).demoMode;
  const agg = await svc.db.review.aggregate({
    where: { productId, status: "PUBLISHED", OR: demo ? [{ isDemo: false }, { isDemo: true, locale: "en" }] : [{ isDemo: false }] },
    _avg: { rating: true },
    _count: { _all: true },
  });
  await svc.db.product.update({
    where: { id: productId },
    data: { ratingAvg: Math.round((agg._avg.rating ?? 0) * 10) / 10, ratingCount: agg._count._all },
  });
}

export function marketingRoutes(svc: Services) {
  const r = Router();
  const db = svc.db;
  const T = ["Admin: marketing"];

  // ── Discount codes ──
  const couponBody = z
    .object({
      code: couponCodeSchema,
      description: z.string().trim().max(200).nullable().optional(),
      kind: z.enum(["PERCENT", "FIXED", "FREE_DELIVERY"]),
      value: z.number().int().min(0).max(100_000_00),
      minSubtotalMinor: z.number().int().min(0).default(0),
      maxDiscountMinor: z.number().int().min(0).nullable().optional(),
      startsAt: z.coerce.date().nullable().optional(),
      endsAt: z.coerce.date().nullable().optional(),
      usageLimit: z.number().int().min(1).nullable().optional(),
      perCustomerLimit: z.number().int().min(1).nullable().optional(),
      productIds: z.array(z.string().max(64)).max(200).default([]),
      categoryIds: z.array(z.string().max(64)).max(50).default([]),
      isActive: z.boolean().default(true),
    })
    .refine((c) => c.kind !== "PERCENT" || (c.value >= 1 && c.value <= 100), { message: "A percentage is between 1 and 100", path: ["value"] })
    .refine((c) => !c.startsAt || !c.endsAt || c.startsAt < c.endsAt, { message: "The end must be after the start", path: ["endsAt"] });

  route(r, svc, { method: "get", path: "/api/v1/admin/coupons", summary: "Discount codes", tags: T, access: "staff", permission: "marketing.edit" }, () =>
    db.coupon.findMany({ orderBy: { createdAt: "desc" }, include: { _count: { select: { redemptions: true } } } }),
  );
  route(r, svc, { method: "post", path: "/api/v1/admin/coupons", summary: "Create a discount code", tags: T, access: "staff", permission: "marketing.edit", body: couponBody, status: 201 }, async ({ req, body }) => {
    const c = await db.coupon.create({ data: body });
    await audit(svc, req, { action: "coupon.create", entity: "Coupon", entityId: c.id, after: c });
    return c;
  });
  route(r, svc, { method: "put", path: "/api/v1/admin/coupons/:id", summary: "Edit a discount code", tags: T, access: "staff", permission: "marketing.edit", params: idParams, body: couponBody }, async ({ req, params, body }) => {
    const before = await db.coupon.findUnique({ where: { id: params.id } });
    if (!before) throw notFound();
    const c = await db.coupon.update({ where: { id: params.id }, data: body });
    await audit(svc, req, { action: "coupon.update", entity: "Coupon", entityId: c.id, before, after: c });
    return c;
  });
  route(r, svc, { method: "delete", path: "/api/v1/admin/coupons/:id", summary: "Delete an unused code (switch used ones off instead)", tags: T, access: "staff", permission: "marketing.edit", params: idParams }, async ({ req, params }) => {
    const c = await db.coupon.findUnique({ where: { id: params.id } });
    if (!c) throw notFound();
    if (c.usedCount > 0) throw badRequest("in_use", "This code has been used. Switch it off instead.");
    await db.coupon.delete({ where: { id: c.id } });
    await audit(svc, req, { action: "coupon.delete", entity: "Coupon", entityId: c.id, summary: c.code });
    return ok;
  });

  // ── Gift cards ──
  route(r, svc, { method: "get", path: "/api/v1/admin/gift-cards", summary: "Gift cards (codes are never shown again after issue)", tags: T, access: "staff", permission: "marketing.edit", query: pageQuery }, async ({ query }) => {
    const [rows, total] = await Promise.all([
      db.giftCard.findMany({
        orderBy: { createdAt: "desc" },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        include: { transactions: { orderBy: { createdAt: "desc" }, take: 10 } },
      }),
      db.giftCard.count(),
    ]);
    return paginate(rows.map((g) => ({ ...g, codeHash: undefined })), total, query.page, query.pageSize);
  });

  route(
    r,
    svc,
    {
      method: "post",
      path: "/api/v1/admin/gift-cards",
      summary: "Issue a gift card; the code is returned once",
      tags: T,
      access: "staff",
      permission: "marketing.edit",
      sensitive: true,
      body: z.object({
        amountMinor: z.number().int().min(100).max(100_000_00),
        expiresAt: z.coerce.date().nullable().optional(),
        recipientEmail: emailSchema.nullable().optional(),
        recipientName: nameSchema.nullable().optional(),
        from: z.string().trim().max(80).optional().default(""),
        message: z.string().trim().max(300).nullable().optional(),
        send: z.boolean().default(false),
        locale: z.enum(["ar", "he", "en"]).default("ar"),
      }),
      status: 201,
    },
    async ({ req, body }) => {
      const store = await getSetting(db, "store");
      const raw = friendlyCode(16);
      const code = raw.match(/.{4}/g)!.join("-");
      const card = await db.$transaction(async (tx) => {
        const g = await tx.giftCard.create({
          data: {
            codeHash: sha256(raw),
            last4: raw.slice(-4),
            initialMinor: body.amountMinor,
            balanceMinor: body.amountMinor,
            currency: store.currency,
            expiresAt: body.expiresAt ?? null,
            recipientEmail: body.recipientEmail ?? null,
            recipientName: body.recipientName ?? null,
            message: body.message ?? null,
          },
        });
        await tx.giftCardTransaction.create({ data: { giftCardId: g.id, kind: "ISSUE", amountMinor: body.amountMinor, createdById: req.ctx.staff!.id } });
        if (body.send && body.recipientEmail) {
          await queueMessage(tx, {
            channel: "EMAIL",
            to: body.recipientEmail,
            template: "gift_card",
            locale: body.locale,
            payload: { from: body.from || "Velours", amount: { minor: body.amountMinor, currency: store.currency }, code, message: body.message ?? "" },
          });
        }
        await audit(svc, req, { action: "giftcard.issue", entity: "GiftCard", entityId: g.id, summary: `ending ${g.last4}`, after: { amountMinor: body.amountMinor, last4: g.last4 } }, tx);
        return g;
      });
      if (body.send) void svc.jobs.enqueue("outbox:flush");
      return { id: card.id, code, last4: card.last4 };
    },
  );

  route(
    r,
    svc,
    {
      method: "post",
      path: "/api/v1/admin/gift-cards/:id/adjust",
      summary: "Correct a gift card balance or switch it off",
      tags: T,
      access: "staff",
      permission: "marketing.edit",
      sensitive: true,
      params: idParams,
      body: z.object({ amountMinor: z.number().int().min(-100_000_00).max(100_000_00).default(0), isActive: z.boolean().optional(), note: z.string().trim().min(3).max(200) }),
    },
    async ({ req, params, body }) => {
      const g = await db.giftCard.findUnique({ where: { id: params.id } });
      if (!g) throw notFound();
      if (g.balanceMinor + body.amountMinor < 0) throw badRequest("negative", "The balance cannot go below zero");
      await db.$transaction([
        db.giftCard.update({ where: { id: g.id }, data: { balanceMinor: { increment: body.amountMinor }, ...(body.isActive !== undefined ? { isActive: body.isActive } : {}) } }),
        db.giftCardTransaction.create({ data: { giftCardId: g.id, kind: "ADJUST", amountMinor: body.amountMinor, note: body.note, createdById: req.ctx.staff!.id } }),
      ]);
      await audit(svc, req, { action: "giftcard.adjust", entity: "GiftCard", entityId: g.id, summary: body.note, after: { amountMinor: body.amountMinor, isActive: body.isActive, note: body.note } });
      return ok;
    },
  );

  // ── Automatic promotions ──
  const promotionBody = z.object({
    name: requiredLocalizedText(80),
    kind: z.enum(["PERCENT_CATEGORY", "PERCENT_COLLECTION", "PERCENT_PRODUCTS"]),
    value: z.number().int().min(1).max(90),
    targetIds: z.array(z.string().max(64)).min(1).max(200),
    startsAt: z.coerce.date().nullable().optional(),
    endsAt: z.coerce.date().nullable().optional(),
    isActive: z.boolean().default(true),
    banner: z.object({ text: localizedText(160), link: z.string().max(200).optional() }).nullable().optional(),
  });
  const promoData = (b: z.infer<typeof promotionBody>) => ({ ...b, banner: (b.banner ?? undefined) as never });

  route(r, svc, { method: "get", path: "/api/v1/admin/promotions", summary: "Automatic discounts", tags: T, access: "staff", permission: "marketing.edit" }, () =>
    db.promotion.findMany({ orderBy: { createdAt: "desc" } }),
  );
  route(r, svc, { method: "post", path: "/api/v1/admin/promotions", summary: "Create an automatic discount", tags: T, access: "staff", permission: "marketing.edit", body: promotionBody, status: 201 }, async ({ req, body }) => {
    const p = await db.promotion.create({ data: promoData(body) });
    await audit(svc, req, { action: "promotion.create", entity: "Promotion", entityId: p.id, after: p });
    return p;
  });
  route(r, svc, { method: "put", path: "/api/v1/admin/promotions/:id", summary: "Edit an automatic discount", tags: T, access: "staff", permission: "marketing.edit", params: idParams, body: promotionBody }, async ({ req, params, body }) => {
    const p = await db.promotion.update({ where: { id: params.id }, data: promoData(body) });
    await audit(svc, req, { action: "promotion.update", entity: "Promotion", entityId: p.id, after: p });
    return p;
  });
  route(r, svc, { method: "delete", path: "/api/v1/admin/promotions/:id", summary: "Delete an automatic discount", tags: T, access: "staff", permission: "marketing.edit", params: idParams }, async ({ req, params }) => {
    await db.promotion.delete({ where: { id: params.id } });
    await audit(svc, req, { action: "promotion.delete", entity: "Promotion", entityId: params.id });
    return ok;
  });

  // ── Newsletter ──
  route(
    r,
    svc,
    {
      method: "get",
      path: "/api/v1/admin/newsletter",
      summary: "Subscribers",
      tags: T,
      access: "staff",
      permission: "marketing.edit",
      query: pageQuery.extend({ status: z.enum(["PENDING", "ACTIVE", "UNSUBSCRIBED"]).optional(), q: z.string().trim().max(80).optional() }),
    },
    async ({ query }) => {
      const where = { ...(query.status ? { status: query.status } : {}), ...(query.q ? { email: { contains: query.q.toLowerCase() } } : {}) };
      const [rows, total, counts] = await Promise.all([
        db.newsletterSubscriber.findMany({ where, orderBy: { createdAt: "desc" }, skip: (query.page - 1) * query.pageSize, take: query.pageSize }),
        db.newsletterSubscriber.count({ where }),
        db.newsletterSubscriber.groupBy({ by: ["status"], _count: { _all: true } }),
      ]);
      return {
        ...paginate(rows.map((s) => ({ ...s, tokenHash: undefined })), total, query.page, query.pageSize),
        counts: Object.fromEntries(counts.map((c) => [c.status, c._count._all])),
      };
    },
  );

  describeRoute({
    method: "get",
    path: "/api/v1/admin/newsletter/export.csv",
    summary: "Download the confirmed newsletter subscribers as CSV",
    description: "Staff permission: marketing.edit. Needs a password confirmation in the last 10 minutes (POST /api/v1/admin/auth/confirm).",
    tags: ["Admin: marketing"],
    access: "staff",
    produces: "text/csv",
  });
  r.get("/api/v1/admin/newsletter/export.csv", async (req, res, next) => {
    try {
      const staff = req.ctx.staff;
      if (!staff?.permissions.has("marketing.edit")) {
        res.status(staff ? 403 : 401).json({ error: { code: "forbidden", message: "Not allowed" } });
        return;
      }
      if (!req.ctx.staffElevatedUntil || req.ctx.staffElevatedUntil < svc.now()) {
        res.status(403).json({ error: { code: "confirm_password", message: "Confirm your password to continue" } });
        return;
      }
      const rows = await db.newsletterSubscriber.findMany({ where: { status: "ACTIVE" }, orderBy: { createdAt: "asc" } });
      // Cells starting with = + - @ are prefixed so spreadsheets do not run them as formulas.
      const cell = (v: string) => `"${(/^[=+\-@]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;
      const csv = ["email,locale,confirmed_at", ...rows.map((s) => [cell(s.email), cell(s.locale), cell(s.confirmedAt?.toISOString() ?? "")].join(","))].join("\n");
      await audit(svc, req, { action: "newsletter.export", entity: "Newsletter", summary: `${rows.length} addresses`, after: { count: rows.length } });
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", 'attachment; filename="newsletter.csv"');
      res.send(`﻿${csv}`);
    } catch (err) {
      next(err);
    }
  });

  route(r, svc, { method: "delete", path: "/api/v1/admin/newsletter/:id", summary: "Remove a subscriber", tags: T, access: "staff", permission: "marketing.edit", params: idParams }, async ({ req, params }) => {
    await db.newsletterSubscriber.delete({ where: { id: params.id } });
    await audit(svc, req, { action: "newsletter.remove", entity: "Newsletter", entityId: params.id });
    return ok;
  });

  route(
    r,
    svc,
    {
      method: "post",
      path: "/api/v1/admin/newsletter/send",
      summary: "Send a campaign to confirmed subscribers (or a test to one address)",
      tags: T,
      access: "staff",
      permission: "marketing.edit",
      sensitive: true,
      body: z.object({ subject: requiredLocalizedText(140), body: requiredLocalizedText(5000), testTo: emailSchema.optional() }),
    },
    async ({ req, body }) => {
      const recipients = body.testTo
        ? [{ email: body.testTo, locale: "en" }]
        : await db.newsletterSubscriber.findMany({ where: { status: "ACTIVE" }, select: { email: true, locale: true } });
      for (const [i, s] of recipients.entries()) {
        const token = newsletterToken(svc.env.appSecret, s.email);
        await queueMessage(db, {
          channel: "EMAIL",
          to: s.email,
          template: "campaign",
          locale: s.locale,
          // Spread over time so the mail provider's sending limits are respected.
          delayMs: Math.floor(i / 50) * 60_000,
          payload: {
            subject: body.subject,
            body: body.body,
            unsubscribe: `${svc.env.PUBLIC_WEB_URL}/${s.locale}/newsletter?leave=${token}&e=${encodeURIComponent(s.email)}`,
          },
        });
      }
      if (!body.testTo) await audit(svc, req, { action: "newsletter.send", entity: "Newsletter", summary: `${recipients.length} recipients`, after: { count: recipients.length, subject: body.subject } });
      void svc.jobs.enqueue("outbox:flush");
      return { queued: recipients.length };
    },
  );

  // ── Reviews ──
  route(
    r,
    svc,
    {
      method: "get",
      path: "/api/v1/admin/reviews",
      summary: "Reviews to moderate",
      tags: T,
      access: "staff",
      permission: "reviews.moderate",
      query: pageQuery.extend({ status: z.enum(["PENDING", "PUBLISHED", "HIDDEN"]).optional() }),
    },
    async ({ query }) => {
      const where = query.status ? { status: query.status } : {};
      const [rows, total] = await Promise.all([
        db.review.findMany({ where, orderBy: { createdAt: "desc" }, skip: (query.page - 1) * query.pageSize, take: query.pageSize, include: { product: { select: { name: true, slug: true } } } }),
        db.review.count({ where }),
      ]);
      return paginate(rows, total, query.page, query.pageSize);
    },
  );

  route(
    r,
    svc,
    {
      method: "patch",
      path: "/api/v1/admin/reviews/:id",
      summary: "Publish or hide a review",
      tags: T,
      access: "staff",
      permission: "reviews.moderate",
      params: idParams,
      body: z.object({ status: z.enum(["PENDING", "PUBLISHED", "HIDDEN"]) }),
    },
    async ({ req, params, body }) => {
      const rv = await db.review.update({ where: { id: params.id }, data: { status: body.status } });
      await recomputeRating(svc, rv.productId);
      await audit(svc, req, { action: "review.moderate", entity: "Review", entityId: rv.id, summary: body.status, after: { status: body.status } });
      return rv;
    },
  );

  route(r, svc, { method: "delete", path: "/api/v1/admin/reviews/:id", summary: "Delete a review", tags: T, access: "staff", permission: "reviews.moderate", params: idParams }, async ({ req, params }) => {
    const rv = await db.review.delete({ where: { id: params.id } });
    await recomputeRating(svc, rv.productId);
    await audit(svc, req, { action: "review.delete", entity: "Review", entityId: rv.id });
    return ok;
  });

  return r;
}
