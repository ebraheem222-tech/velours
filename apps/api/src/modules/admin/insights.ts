import { Router } from "express";
import { z } from "zod";
import { addDays, zonedParts } from "@velours/shared";
import type { Services } from "../../lib/context";
import { audit } from "../../lib/audit";
import { notFound } from "../../lib/errors";
import { idParams, ok, pageQuery, paginate, route } from "../../lib/http";
import { getSetting } from "../../lib/settings";
import { stockLeft } from "../catalog/serialize";
import { capacityFor } from "../checkout/capacity";

const PAID = ["PAID", "PARTIALLY_REFUNDED", "REFUNDED"] as const;

export function insightRoutes(svc: Services) {
  const r = Router();
  const db = svc.db;

  route(
    r,
    svc,
    {
      method: "get",
      path: "/api/v1/admin/dashboard",
      summary: "Sales, orders, kitchen load and things that need attention",
      tags: ["Admin: dashboard"],
      access: "staff",
      permission: "dashboard.view",
      query: z.object({ days: z.coerce.number().int().refine((d) => [7, 30, 90].includes(d)).default(30) }),
    },
    async ({ query }) => {
      const [store, hours] = await Promise.all([getSetting(db, "store"), getSetting(db, "hours")]);
      const now = svc.now();
      const today = zonedParts(now, store.timezone).day;
      const since = new Date(now.getTime() - query.days * 86_400_000);
      const prevSince = new Date(since.getTime() - query.days * 86_400_000);
      const paidWhere = (from: Date, to: Date) => ({ paymentStatus: { in: [...PAID] }, paidAt: { gte: from, lt: to } });

      const [orders, prev, topRaw, open, approvals, counted, unconfirmed, messages, inquiries, outboxProblems, upcoming, overrides] = await Promise.all([
        db.order.findMany({ where: paidWhere(since, now), select: { paidAt: true, totalMinor: true, refundedMinor: true, requiresApproval: true, fulfillment: true } }),
        db.order.aggregate({ where: paidWhere(prevSince, since), _sum: { totalMinor: true, refundedMinor: true }, _count: { _all: true } }),
        db.orderItem.groupBy({
          by: ["productId"],
          where: { productId: { not: null }, order: paidWhere(since, now) },
          _sum: { quantity: true, lineTotalMinor: true },
          orderBy: { _sum: { lineTotalMinor: "desc" } },
          take: 8,
        }),
        db.order.groupBy({ by: ["status"], where: { status: { in: ["PAID", "AWAITING_APPROVAL", "CONFIRMED", "IN_PRODUCTION", "READY", "OUT_FOR_DELIVERY"] } }, _count: { _all: true } }),
        db.order.count({ where: { status: "AWAITING_APPROVAL" } }),
        db.product.findMany({ where: { stockMode: "STOCKED", status: "ACTIVE" }, orderBy: { sortOrder: "asc" }, select: { id: true, name: true, stockQty: true, variants: { where: { isActive: true }, select: { stockQty: true } } } }),
        db.product.count({ where: { status: "ACTIVE", allergensConfirmedAt: null } }),
        db.contactMessage.count({ where: { status: "NEW" } }),
        db.inquiry.count({ where: { status: "NEW" } }),
        db.outboxMessage.groupBy({ by: ["status"], where: { status: { in: ["FAILED", "SKIPPED"] }, createdAt: { gte: since } }, _count: { _all: true } }),
        db.order.groupBy({
          by: ["day"],
          where: { day: { gte: today, lte: addDays(today, 6) }, status: { in: ["PAID", "AWAITING_APPROVAL", "CONFIRMED", "IN_PRODUCTION", "READY", "OUT_FOR_DELIVERY"] } },
          _sum: { capacityUnits: true },
          _count: { _all: true },
        }),
        db.dayOverride.findMany({ where: { day: { gte: today, lte: addDays(today, 6) } } }),
      ]);

      const series = new Map<string, { day: string; orders: number; revenueMinor: number }>();
      for (let i = query.days - 1; i >= 0; i--) {
        const d = addDays(today, -i);
        series.set(d, { day: d, orders: 0, revenueMinor: 0 });
      }
      let revenue = 0;
      let custom = 0;
      let delivery = 0;
      for (const o of orders) {
        const net = o.totalMinor - o.refundedMinor;
        revenue += net;
        if (o.requiresApproval) custom++;
        if (o.fulfillment === "DELIVERY") delivery++;
        const d = zonedParts(o.paidAt!, store.timezone).day;
        const row = series.get(d);
        if (row) {
          row.orders++;
          row.revenueMinor += net;
        }
      }
      const prevRevenue = (prev._sum.totalMinor ?? 0) - (prev._sum.refundedMinor ?? 0);
      const products = await db.product.findMany({ where: { id: { in: topRaw.map((t) => t.productId!) } }, select: { id: true, name: true, slug: true } });

      return {
        currency: store.currency,
        days: query.days,
        revenueMinor: revenue,
        previousRevenueMinor: prevRevenue,
        orders: orders.length,
        previousOrders: prev._count._all,
        averageOrderMinor: orders.length ? Math.round(revenue / orders.length) : 0,
        customCakeShare: orders.length ? custom / orders.length : 0,
        deliveryShare: orders.length ? delivery / orders.length : 0,
        series: [...series.values()],
        topProducts: topRaw.map((t) => ({
          product: products.find((p) => p.id === t.productId) ?? null,
          quantity: t._sum.quantity ?? 0,
          revenueMinor: t._sum.lineTotalMinor ?? 0,
        })),
        openByStatus: Object.fromEntries(open.map((o) => [o.status, o._count._all])),
        week: Array.from({ length: 7 }, (_, i) => {
          const day = addDays(today, i);
          const cap = capacityFor(day, hours, overrides.find((o) => o.day === day));
          const row = upcoming.find((u) => u.day === day);
          return { day, capacityUnits: cap.units, closed: cap.closed, usedUnits: row?._sum.capacityUnits ?? 0, orders: row?._count._all ?? 0 };
        }),
        attention: {
          awaitingApproval: approvals,
          // Counted as the store counts them: by size when there are sizes.
          lowStock: counted
            .map(({ variants, ...p }) => ({ ...p, stockQty: stockLeft({ ...p, variants }) }))
            .filter((p) => p.stockQty <= 3)
            .slice(0, 10),
          unconfirmedAllergens: unconfirmed,
          newMessages: messages,
          newInquiries: inquiries,
          undeliveredMessages: outboxProblems.reduce((s, o) => s + o._count._all, 0),
          emailConnected: Boolean(svc.env.SMTP_URL),
        },
      };
    },
  );

  // ── Customers ──

  route(
    r,
    svc,
    {
      method: "get",
      path: "/api/v1/admin/customers",
      summary: "Customers",
      tags: ["Admin: customers"],
      access: "staff",
      permission: "customers.view",
      query: pageQuery.extend({ q: z.string().trim().max(80).optional() }),
    },
    async ({ query }) => {
      const where = {
        kind: "CUSTOMER" as const,
        ...(query.q ? { OR: [{ email: { contains: query.q.toLowerCase() } }, { name: { contains: query.q, mode: "insensitive" as const } }, { phone: { contains: query.q } }] } : {}),
      };
      const [rows, total] = await Promise.all([
        db.user.findMany({ where, orderBy: { createdAt: "desc" }, skip: (query.page - 1) * query.pageSize, take: query.pageSize }),
        db.user.count({ where }),
      ]);
      const stats = await db.order.groupBy({
        by: ["userId"],
        where: { userId: { in: rows.map((u) => u.id) }, paymentStatus: { in: [...PAID] } },
        _count: { _all: true },
        _sum: { totalMinor: true, refundedMinor: true },
        _max: { createdAt: true },
      });
      return paginate(
        rows.map((u) => {
          const s = stats.find((x) => x.userId === u.id);
          return {
            id: u.id,
            name: u.name,
            email: u.email,
            phone: u.phone,
            isActive: u.isActive,
            marketingOptIn: u.marketingOptIn,
            createdAt: u.createdAt,
            orders: s?._count._all ?? 0,
            spentMinor: (s?._sum.totalMinor ?? 0) - (s?._sum.refundedMinor ?? 0),
            lastOrderAt: s?._max.createdAt ?? null,
          };
        }),
        total,
        query.page,
        query.pageSize,
      );
    },
  );

  route(r, svc, { method: "get", path: "/api/v1/admin/customers/:id", summary: "One customer", tags: ["Admin: customers"], access: "staff", permission: "customers.view", params: idParams }, async ({ params }) => {
    const u = await db.user.findFirst({
      where: { id: params.id, kind: "CUSTOMER" },
      include: { addresses: true, orders: { orderBy: { createdAt: "desc" }, take: 50, select: { id: true, number: true, status: true, totalMinor: true, currency: true, day: true, createdAt: true } } },
    });
    if (!u) throw notFound();
    const newsletter = await db.newsletterSubscriber.findUnique({ where: { email: u.email }, select: { status: true } });
    return {
      id: u.id,
      name: u.name,
      email: u.email,
      phone: u.phone,
      locale: u.locale,
      isActive: u.isActive,
      blockedReason: u.blockedReason,
      marketingOptIn: u.marketingOptIn,
      newsletter: newsletter?.status ?? null,
      createdAt: u.createdAt,
      lastLoginAt: u.lastLoginAt,
      addresses: u.addresses,
      orders: u.orders,
    };
  });

  route(
    r,
    svc,
    {
      method: "patch",
      path: "/api/v1/admin/customers/:id",
      summary: "Block or unblock a customer",
      tags: ["Admin: customers"],
      access: "staff",
      permission: "customers.edit",
      params: idParams,
      body: z.object({ isActive: z.boolean(), blockedReason: z.string().trim().max(200).nullable().optional() }),
    },
    async ({ req, params, body }) => {
      const u = await db.user.findFirst({ where: { id: params.id, kind: "CUSTOMER" } });
      if (!u) throw notFound();
      await db.user.update({ where: { id: u.id }, data: { isActive: body.isActive, blockedReason: body.isActive ? null : (body.blockedReason ?? null) } });
      if (!body.isActive) await db.session.updateMany({ where: { userId: u.id, revokedAt: null }, data: { revokedAt: svc.now() } });
      await audit(svc, req, { action: body.isActive ? "customer.unblock" : "customer.block", entity: "User", entityId: u.id, summary: body.blockedReason ?? undefined });
      return ok;
    },
  );

  // ── Messages ──

  route(
    r,
    svc,
    { method: "get", path: "/api/v1/admin/messages", summary: "Contact form messages", tags: ["Admin: messages"], access: "staff", permission: "messages.view", query: pageQuery.extend({ status: z.enum(["NEW", "READ", "ARCHIVED"]).optional() }) },
    async ({ query }) => {
      const where = query.status ? { status: query.status } : { status: { not: "ARCHIVED" } };
      const [rows, total] = await Promise.all([
        db.contactMessage.findMany({ where, orderBy: { createdAt: "desc" }, skip: (query.page - 1) * query.pageSize, take: query.pageSize }),
        db.contactMessage.count({ where }),
      ]);
      return paginate(rows, total, query.page, query.pageSize);
    },
  );
  route(
    r,
    svc,
    { method: "patch", path: "/api/v1/admin/messages/:id", summary: "Mark a message read or archived", tags: ["Admin: messages"], access: "staff", permission: "messages.view", params: idParams, body: z.object({ status: z.enum(["NEW", "READ", "ARCHIVED"]) }) },
    async ({ params, body }) => db.contactMessage.update({ where: { id: params.id }, data: { status: body.status } }),
  );

  route(
    r,
    svc,
    {
      method: "get",
      path: "/api/v1/admin/inquiries",
      summary: "Wedding, event and corporate requests",
      tags: ["Admin: messages"],
      access: "staff",
      permission: "messages.view",
      query: pageQuery.extend({ status: z.enum(["NEW", "IN_PROGRESS", "WON", "LOST"]).optional() }),
    },
    async ({ query }) => {
      const where = query.status ? { status: query.status } : {};
      const [rows, total] = await Promise.all([
        db.inquiry.findMany({ where, orderBy: [{ status: "asc" }, { eventDate: "asc" }], skip: (query.page - 1) * query.pageSize, take: query.pageSize }),
        db.inquiry.count({ where }),
      ]);
      return paginate(rows, total, query.page, query.pageSize);
    },
  );
  route(
    r,
    svc,
    {
      method: "patch",
      path: "/api/v1/admin/inquiries/:id",
      summary: "Update an event request",
      tags: ["Admin: messages"],
      access: "staff",
      permission: "messages.view",
      params: idParams,
      body: z.object({ status: z.enum(["NEW", "IN_PROGRESS", "WON", "LOST"]).optional(), notes: z.string().trim().max(3000).optional() }),
    },
    async ({ params, body }) => db.inquiry.update({ where: { id: params.id }, data: body }),
  );

  route(
    r,
    svc,
    {
      method: "get",
      path: "/api/v1/admin/outbox",
      summary: "Emails and text messages the store sent or tried to send",
      tags: ["Admin: messages"],
      access: "staff",
      permission: "messages.view",
      query: pageQuery.extend({ status: z.enum(["PENDING", "SENDING", "SENT", "FAILED", "SKIPPED"]).optional() }),
    },
    async ({ query }) => {
      const where = query.status ? { status: query.status } : {};
      const [rows, total] = await Promise.all([
        db.outboxMessage.findMany({ where, orderBy: { createdAt: "desc" }, skip: (query.page - 1) * query.pageSize, take: query.pageSize }),
        db.outboxMessage.count({ where }),
      ]);
      // Password reset links and gift card codes are secrets: the admin sees that they were sent, not their content.
      return paginate(
        rows.map((m) => (m.template === "password_reset" || m.template === "gift_card" ? { ...m, payload: { hidden: true } } : m)),
        total,
        query.page,
        query.pageSize,
      );
    },
  );
  route(r, svc, { method: "post", path: "/api/v1/admin/outbox/:id/retry", summary: "Try sending a message again", tags: ["Admin: messages"], access: "staff", permission: "messages.view", params: idParams }, async ({ params }) => {
    await db.outboxMessage.updateMany({ where: { id: params.id, status: { in: ["FAILED", "SKIPPED"] } }, data: { status: "PENDING", attempts: 0, sendAfter: svc.now() } });
    void svc.jobs.enqueue("outbox:flush");
    return ok;
  });

  return r;
}
