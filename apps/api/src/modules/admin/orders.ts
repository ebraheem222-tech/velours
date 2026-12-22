import { Router } from "express";
import { z } from "zod";
import { addDays, dayKeySchema, ORDER_STATUSES, PRODUCTION_STATUSES, STAFF_TRANSITIONS, type OrderStatus } from "@velours/shared";
import type { Services } from "../../lib/context";
import { audit } from "../../lib/audit";
import { badRequest, conflict, HttpError, notFound } from "../../lib/errors";
import { describeRoute, idParams, ok, pageQuery, paginate, route } from "../../lib/http";
import { getSetting } from "../../lib/settings";
import { zonedParts } from "@velours/shared";
import { capacityFor, ordersInSlot, usedUnits } from "../checkout/capacity";
import { queueMessage } from "../notifications/outbox";
import { bakeDay, changeStatus, decideDesign, refundPayment } from "../orders/service";
import { mediaDto } from "../catalog/serialize";

const ACTIVE: OrderStatus[] = ["PAID", "AWAITING_APPROVAL", "CONFIRMED", "IN_PRODUCTION", "READY", "OUT_FOR_DELIVERY"];

export function orderAdminRoutes(svc: Services) {
  const r = Router();
  const db = svc.db;
  const T = ["Admin: orders"];

  const listQuery = pageQuery.extend({
    status: z.enum(ORDER_STATUSES).optional(),
    open: z.enum(["1"]).optional(),
    day: dayKeySchema.optional(),
    from: dayKeySchema.optional(),
    to: dayKeySchema.optional(),
    fulfillment: z.enum(["DELIVERY", "PICKUP"]).optional(),
    approval: z.enum(["1"]).optional(),
    q: z.string().trim().max(80).optional(),
    sort: z.enum(["created", "day"]).default("created"),
  });

  route(r, svc, { method: "get", path: "/api/v1/admin/orders", summary: "Orders with filters", tags: T, access: "staff", permission: "orders.view", query: listQuery }, async ({ query }) => {
    const where = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.open ? { status: { in: ACTIVE } } : {}),
      ...(query.approval ? { status: "AWAITING_APPROVAL" as const } : {}),
      ...(query.day ? { day: query.day } : {}),
      ...(query.from || query.to ? { day: { ...(query.from ? { gte: query.from } : {}), ...(query.to ? { lte: query.to } : {}) } } : {}),
      ...(query.fulfillment ? { fulfillment: query.fulfillment } : {}),
      ...(query.q
        ? {
            OR: [
              { number: { contains: query.q.toUpperCase() } },
              { email: { contains: query.q.toLowerCase() } },
              { name: { contains: query.q, mode: "insensitive" as const } },
              // Only text that looks like a phone number searches phones ("HAYDW6" must not match every 6).
              ...(/^[\d\s()+-]{3,}$/.test(query.q) ? [{ phone: { contains: query.q.trim() } }, { phone: { contains: query.q.replace(/\D/g, "") } }] : []),
            ],
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      db.order.findMany({
        where,
        orderBy: query.sort === "day" ? [{ day: "asc" }, { slotKey: "asc" }] : { createdAt: "desc" },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        include: { items: { select: { name: true, quantity: true, productType: true } } },
      }),
      db.order.count({ where }),
    ]);
    return paginate(
      rows.map((o) => ({
        id: o.id,
        number: o.number,
        name: o.name,
        email: o.email,
        status: o.status,
        paymentStatus: o.paymentStatus,
        productionStatus: o.productionStatus,
        approvalStatus: o.approvalStatus,
        fulfillment: o.fulfillment,
        day: o.day,
        slotLabel: o.slotLabel,
        totalMinor: o.totalMinor,
        currency: o.currency,
        requiresApproval: o.requiresApproval,
        createdAt: o.createdAt,
        items: o.items,
      })),
      total,
      query.page,
      query.pageSize,
    );
  });

  route(r, svc, { method: "get", path: "/api/v1/admin/orders/:id", summary: "Everything about one order", tags: T, access: "staff", permission: "orders.view", params: idParams }, async ({ req, params }) => {
    const o = await db.order.findUnique({
      where: { id: params.id },
      include: {
        items: true,
        payments: { orderBy: { createdAt: "asc" } },
        events: { orderBy: { createdAt: "asc" } },
        refunds: { orderBy: { createdAt: "asc" } },
        tasks: { orderBy: [{ day: "asc" }, { stage: "asc" }], include: { assignee: { select: { id: true, name: true } } } },
        user: { select: { id: true, name: true, email: true, createdAt: true } },
      },
    });
    if (!o) throw notFound();
    // Reference photos for custom cakes: served to staff through a signed-in endpoint only.
    const refIds = o.items.flatMap((i) => {
      const c = i.cake as { config?: { referenceImageId?: string | null } } | null;
      return c?.config?.referenceImageId ? [c.config.referenceImageId] : [];
    });
    const refs = refIds.length ? await db.media.findMany({ where: { id: { in: refIds } }, select: { id: true } }) : [];
    const actorIds = [...new Set(o.events.map((e) => e.actorId).filter(Boolean))] as string[];
    const actors = actorIds.length ? await db.user.findMany({ where: { id: { in: actorIds } }, select: { id: true, name: true } }) : [];
    const canRefund = req.ctx.staff!.permissions.has("orders.refund");
    return {
      ...o,
      idempotencyKey: undefined,
      trackingToken: undefined,
      items: o.items.map((i) => ({ ...i, imageUrl: i.imageKey ? svc.storage.publicUrl(i.imageKey) : null })),
      payments: o.payments.map((p) => ({ ...p, meta: undefined, checkoutUrl: undefined })),
      references: refs.map((m) => ({ id: m.id, url: `/api/v1/admin/media/${m.id}/file` })),
      actors: Object.fromEntries(actors.map((a) => [a.id, a.name])),
      allowedStatuses: STAFF_TRANSITIONS[o.status as OrderStatus],
      refundableMinor: canRefund ? Math.max(0, o.payments.filter((p) => p.status === "SUCCEEDED").reduce((s, p) => s + p.amountMinor, 0) - o.refundedMinor) : 0,
    };
  });

  route(
    r,
    svc,
    {
      method: "post",
      path: "/api/v1/admin/orders/:id/status",
      summary: "Move an order to its next status",
      tags: T,
      access: "staff",
      permission: "orders.update",
      params: idParams,
      body: z.object({ status: z.enum(ORDER_STATUSES), note: z.string().trim().max(500).optional() }),
    },
    async ({ req, params, body }) => {
      await changeStatus(svc, req, params.id, body.status, body.note);
      return ok;
    },
  );

  route(
    r,
    svc,
    {
      method: "post",
      path: "/api/v1/admin/orders/:id/design",
      summary: "Approve, reject or ask for changes to a custom cake design",
      tags: T,
      access: "staff",
      permission: "production.approve",
      params: idParams,
      body: z.object({ decision: z.enum(["APPROVED", "CHANGES_REQUESTED", "REJECTED"]), note: z.string().trim().max(1000).default("") }),
    },
    async ({ req, params, body }) => {
      if (body.decision === "REJECTED" && !req.ctx.staff!.permissions.has("orders.refund")) {
        throw new HttpError(403, "forbidden", "Rejecting refunds the customer: it needs the refund permission");
      }
      await decideDesign(svc, req, params.id, body.decision, body.note);
      return ok;
    },
  );

  route(
    r,
    svc,
    {
      method: "post",
      path: "/api/v1/admin/orders/:id/notes",
      summary: "Add an internal note, or message the customer",
      tags: T,
      access: "staff",
      permission: "orders.update",
      params: idParams,
      body: z.object({ message: z.string().trim().min(1).max(2000), toCustomer: z.boolean().default(false) }),
    },
    async ({ req, params, body }) => {
      const o = await db.order.findUnique({ where: { id: params.id } });
      if (!o) throw notFound();
      if (body.toCustomer && !req.ctx.staff!.permissions.has("orders.message")) throw new HttpError(403, "forbidden", "You cannot message customers");
      await db.$transaction(async (tx) => {
        await tx.orderEvent.create({
          data: { orderId: o.id, type: body.toCustomer ? "message" : "note", message: body.message, actorId: req.ctx.staff!.id, visibleToCustomer: body.toCustomer },
        });
        if (body.toCustomer) {
          await queueMessage(tx, {
            channel: "EMAIL",
            to: o.email,
            template: "order_message",
            locale: o.locale,
            payload: { number: o.number, body: body.message, link: `${svc.env.PUBLIC_WEB_URL}/${o.locale}/track/${o.number}?t=${o.trackingToken}` },
          });
        }
      });
      if (body.toCustomer) void svc.jobs.enqueue("outbox:flush");
      return ok;
    },
  );

  route(
    r,
    svc,
    {
      method: "post",
      path: "/api/v1/admin/orders/:id/reschedule",
      summary: "Move an order to another day or time",
      tags: T,
      access: "staff",
      permission: "orders.update",
      params: idParams,
      body: z.object({ date: dayKeySchema, slot: z.string().max(40), overCapacity: z.boolean().default(false), notify: z.boolean().default(true) }),
    },
    async ({ req, params, body }) => {
      const o = await db.order.findUnique({ where: { id: params.id }, include: { items: { select: { id: true, productType: true, capacityUnits: true } } } });
      if (!o) throw notFound();
      if (["DELIVERED", "PICKED_UP", "CANCELLED", "EXPIRED", "PAYMENT_FAILED"].includes(o.status)) throw conflict("closed", "This order is closed");
      const slot = await db.timeSlot.findUnique({ where: { key: body.slot } });
      if (!slot || !slot.isActive) throw badRequest("slot_invalid", "Choose another time");
      const [hours, store] = await Promise.all([getSetting(db, "hours"), getSetting(db, "store")]);
      const now = svc.now();
      const today = zonedParts(now, store.timezone).day;
      await db.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`capacity:${body.date}`}))`;
        if (!body.overCapacity) {
          const cap = capacityFor(body.date, hours, await tx.dayOverride.findUnique({ where: { day: body.date } }));
          if (cap.closed) throw conflict("day_closed", "The bakery is closed that day (tick 'over capacity' to book anyway)");
          const used = (await usedUnits(tx, body.date, now)) - (o.day === body.date ? o.capacityUnits : 0);
          if (used + o.capacityUnits > cap.units) throw conflict("capacity_full", "That day is full (tick 'over capacity' to book anyway)");
          if (slot.maxOrders !== null && (await ordersInSlot(tx, body.date, slot.key, now)) >= slot.maxOrders && !(o.day === body.date && o.slotKey === slot.key)) {
            throw conflict("slot_full", "That time is full");
          }
        }
        const shift = Math.round((Date.parse(body.date) - Date.parse(o.day)) / 86_400_000);
        await tx.order.update({ where: { id: o.id }, data: { day: body.date, slotKey: slot.key, slotLabel: slot.label as never } });
        const tasks = await tx.productionTask.findMany({ where: { orderId: o.id } });
        for (const t of tasks) {
          // Baking still to be done is planned anew: it may be the day before, but not a day that is over.
          const item = t.stage === "BAKE" && t.status !== "DONE" ? o.items.find((i) => i.id === t.orderItemId) : undefined;
          await tx.productionTask.update({ where: { id: t.id }, data: { day: item ? bakeDay(item, body.date, today) : addDays(t.day, shift) } });
        }
        await tx.orderEvent.create({
          data: { orderId: o.id, type: "rescheduled", message: `${o.day} → ${body.date}`, actorId: req.ctx.staff!.id, visibleToCustomer: body.notify },
        });
        await audit(svc, req, { action: "order.reschedule", entity: "Order", entityId: o.id, before: { day: o.day, slot: o.slotKey }, after: { day: body.date, slot: slot.key } }, tx);
      });
      return ok;
    },
  );

  route(
    r,
    svc,
    {
      method: "post",
      path: "/api/v1/admin/orders/:id/production",
      summary: "Set where an order is in the kitchen",
      tags: T,
      access: "staff",
      permission: "production.manage",
      params: idParams,
      body: z.object({ productionStatus: z.enum(PRODUCTION_STATUSES) }),
    },
    async ({ req, params, body }) => {
      const o = await db.order.findUnique({ where: { id: params.id } });
      if (!o) throw notFound();
      await db.order.update({ where: { id: o.id }, data: { productionStatus: body.productionStatus } });
      await db.orderEvent.create({ data: { orderId: o.id, type: "production", message: body.productionStatus, actorId: req.ctx.staff!.id } });
      if (o.status === "CONFIRMED" && body.productionStatus !== "NOT_STARTED") await changeStatus(svc, req, o.id, "IN_PRODUCTION");
      return ok;
    },
  );

  route(
    r,
    svc,
    {
      method: "post",
      path: "/api/v1/admin/orders/:id/refund",
      summary: "Refund all or part of what was paid (send an Idempotency-Key header)",
      tags: T,
      access: "staff",
      permission: "orders.refund",
      sensitive: true,
      params: idParams,
      body: z.object({ amountMinor: z.number().int().min(1), reason: z.string().trim().min(3).max(300), paymentId: z.string().max(64).optional() }),
    },
    async ({ req, params, body }) => {
      const key = req.headers["idempotency-key"];
      if (typeof key !== "string" || !/^[\w-]{16,100}$/.test(key)) throw badRequest("idempotency_key_required", "Missing Idempotency-Key header");
      const refund = await refundPayment(svc, req, params.id, body.amountMinor, body.reason, `admin_${params.id}_${key}`, body.paymentId);
      return refund;
    },
  );

  // Private files (reference photos) for staff.
  describeRoute({
    method: "get",
    path: "/api/v1/admin/media/:id/file",
    summary: "Open a stored file, including customers' private reference photos",
    description: "Staff permission: orders.view or products.view.",
    tags: ["Admin: orders"],
    access: "staff",
    produces: "application/octet-stream",
  });
  r.get("/api/v1/admin/media/:id/file", async (req, res, next) => {
    try {
      const staff = req.ctx.staff;
      if (!staff) throw new HttpError(401, "staff_unauthorized", "Sign in to the admin to continue");
      if (!staff.permissions.has("orders.view") && !staff.permissions.has("products.view")) throw new HttpError(403, "forbidden");
      const m = await db.media.findUnique({ where: { id: String(req.params.id) } });
      if (!m) throw notFound();
      const data = await svc.storage.get(m.storageKey, m.isPrivate);
      if (!data) throw notFound();
      res.setHeader("Content-Type", m.mime);
      res.setHeader("Cache-Control", "private, max-age=300");
      res.setHeader("Content-Disposition", "inline");
      res.end(data);
    } catch (err) {
      next(err);
    }
  });

  // ── Production ──

  route(
    r,
    svc,
    {
      method: "get",
      path: "/api/v1/admin/production/calendar",
      summary: "Capacity booked per day",
      tags: ["Admin: production"],
      access: "staff",
      permission: "production.view",
      query: z.object({ from: dayKeySchema.optional(), days: z.coerce.number().int().min(1).max(62).default(35) }),
    },
    async ({ query }) => {
      const [store, hours] = await Promise.all([getSetting(db, "store"), getSetting(db, "hours")]);
      const today = zonedParts(svc.now(), store.timezone).day;
      const from = query.from ?? today;
      const days = Array.from({ length: query.days }, (_, i) => addDays(from, i));
      const now = svc.now();
      const [overrides, grouped] = await Promise.all([
        db.dayOverride.findMany({ where: { day: { in: days } } }),
        db.order.groupBy({
          by: ["day", "status"],
          where: { day: { in: days }, status: { in: [...ACTIVE, "PENDING_PAYMENT", "DELIVERED", "PICKED_UP"] }, NOT: { status: "PENDING_PAYMENT", expiresAt: { lt: now } } },
          _sum: { capacityUnits: true },
          _count: { _all: true },
        }),
      ]);
      return days.map((day) => {
        const override = overrides.find((o) => o.day === day);
        const cap = capacityFor(day, hours, override);
        const rows = grouped.filter((g) => g.day === day);
        return {
          day,
          closed: cap.closed,
          reason: cap.reason,
          capacityUnits: cap.units,
          usedUnits: rows.reduce((s, g) => s + (g._sum.capacityUnits ?? 0), 0),
          orders: rows.reduce((s, g) => s + g._count._all, 0),
          awaitingApproval: rows.find((g) => g.status === "AWAITING_APPROVAL")?._count._all ?? 0,
          unpaid: rows.find((g) => g.status === "PENDING_PAYMENT")?._count._all ?? 0,
          note: override?.note ?? null,
          override: override ? { isClosed: override.isClosed, capacityUnits: override.capacityUnits } : null,
        };
      });
    },
  );

  route(
    r,
    svc,
    { method: "get", path: "/api/v1/admin/production/day/:day", summary: "The kitchen sheet for one day", tags: ["Admin: production"], access: "staff", permission: "production.view", params: z.object({ day: dayKeySchema }) },
    async ({ params }) => {
      const [orders, tasks] = await Promise.all([
        db.order.findMany({
          where: { day: params.day, status: { in: [...ACTIVE, "DELIVERED", "PICKED_UP"] } },
          orderBy: [{ slotKey: "asc" }, { createdAt: "asc" }],
          include: { items: true },
        }),
        db.productionTask.findMany({
          where: { day: params.day },
          orderBy: [{ stage: "asc" }, { dueTime: "asc" }],
          include: { assignee: { select: { id: true, name: true } }, order: { select: { number: true, status: true } } },
        }),
      ]);
      return {
        day: params.day,
        orders: orders.map((o) => ({
          id: o.id,
          number: o.number,
          name: o.name,
          status: o.status,
          productionStatus: o.productionStatus,
          approvalStatus: o.approvalStatus,
          fulfillment: o.fulfillment,
          slotLabel: o.slotLabel,
          slotKey: o.slotKey,
          notes: o.notes,
          giftMessage: o.giftMessage,
          address: o.fulfillment === "DELIVERY" ? o.address : null,
          phone: o.phone,
          items: o.items.map((i) => ({ name: i.name, variantName: i.variantName, quantity: i.quantity, options: i.options, inscription: i.inscription, cake: i.cake, allergens: i.allergens })),
        })),
        tasks,
        ingredients: await ingredientNeeds(svc, [params.day]),
      };
    },
  );

  route(
    r,
    svc,
    {
      method: "get",
      path: "/api/v1/admin/production/ingredients",
      summary: "Ingredients needed for confirmed orders in a date range",
      tags: ["Admin: production"],
      access: "staff",
      permission: "production.view",
      query: z.object({ from: dayKeySchema, to: dayKeySchema }),
    },
    async ({ query }) => {
      const days: string[] = [];
      for (let d = query.from; d <= query.to && days.length < 31; d = addDays(d, 1)) days.push(d);
      return ingredientNeeds(svc, days);
    },
  );

  route(
    r,
    svc,
    {
      method: "get",
      path: "/api/v1/admin/tasks",
      summary: "Production tasks",
      tags: ["Admin: production"],
      access: "staff",
      permission: "production.view",
      query: z.object({ day: dayKeySchema.optional(), mine: z.enum(["1"]).optional(), status: z.enum(["TODO", "DOING", "DONE"]).optional() }),
    },
    async ({ req, query }) =>
      db.productionTask.findMany({
        where: {
          ...(query.day ? { day: query.day } : { day: { gte: addDays(zonedParts(svc.now(), (await getSetting(db, "store")).timezone).day, -1) } }),
          ...(query.mine ? { assigneeId: req.ctx.staff!.id } : {}),
          ...(query.status ? { status: query.status } : {}),
        },
        orderBy: [{ day: "asc" }, { stage: "asc" }],
        take: 300,
        include: { assignee: { select: { id: true, name: true } }, order: { select: { id: true, number: true, status: true, slotLabel: true } } },
      }),
  );

  route(
    r,
    svc,
    {
      method: "patch",
      path: "/api/v1/admin/tasks/:id",
      summary: "Update a task (anyone may tick off their own; assigning needs production.manage)",
      tags: ["Admin: production"],
      access: "staff",
      permission: "production.view",
      params: idParams,
      body: z.object({
        status: z.enum(["TODO", "DOING", "DONE"]).optional(),
        assigneeId: z.string().max(64).nullable().optional(),
        notes: z.string().trim().max(500).optional(),
        dueTime: z.string().regex(/^\d{2}:\d{2}$/).nullable().optional(),
      }),
    },
    async ({ req, params, body }) => {
      const t = await db.productionTask.findUnique({ where: { id: params.id } });
      if (!t) throw notFound();
      const manager = req.ctx.staff!.permissions.has("production.manage");
      const onlyStatus = body.assigneeId === undefined && body.dueTime === undefined;
      if (!manager && !(onlyStatus && t.assigneeId === req.ctx.staff!.id)) throw new HttpError(403, "forbidden", "You can only update tasks given to you");
      if (body.assigneeId) {
        const staff = await db.user.findFirst({ where: { id: body.assigneeId, kind: "STAFF", isActive: true } });
        if (!staff) throw badRequest("assignee_invalid", "Choose a staff member");
      }
      return db.productionTask.update({
        where: { id: t.id },
        data: {
          ...(body.status ? { status: body.status } : {}),
          ...(body.assigneeId !== undefined ? { assigneeId: body.assigneeId } : {}),
          ...(body.notes !== undefined ? { notes: body.notes } : {}),
          ...(body.dueTime !== undefined ? { dueTime: body.dueTime } : {}),
        },
      });
    },
  );

  // ── Days, delivery zones and time slots ──

  route(
    r,
    svc,
    {
      method: "put",
      path: "/api/v1/admin/days/:day",
      summary: "Close a day or change its capacity",
      tags: ["Admin: delivery"],
      access: "staff",
      permission: "production.manage",
      params: z.object({ day: dayKeySchema }),
      body: z.object({ isClosed: z.boolean(), capacityUnits: z.number().int().min(0).max(10_000).nullable(), note: z.string().trim().max(200).nullable().optional() }),
    },
    async ({ req, params, body }) => {
      const row = await db.dayOverride.upsert({
        where: { day: params.day },
        create: { day: params.day, isClosed: body.isClosed, capacityUnits: body.capacityUnits, note: body.note ?? null },
        update: { isClosed: body.isClosed, capacityUnits: body.capacityUnits, note: body.note ?? null },
      });
      await audit(svc, req, { action: "day.override", entity: "DayOverride", entityId: params.day, after: row });
      return row;
    },
  );

  route(r, svc, { method: "delete", path: "/api/v1/admin/days/:day", summary: "Back to the normal weekly hours for a day", tags: ["Admin: delivery"], access: "staff", permission: "production.manage", params: z.object({ day: dayKeySchema }) }, async ({ req, params }) => {
    await db.dayOverride.deleteMany({ where: { day: params.day } });
    await audit(svc, req, { action: "day.reset", entity: "DayOverride", entityId: params.day });
    return ok;
  });

  const zoneBody = z.object({
    name: z.object({ ar: z.string().trim().max(80).optional(), he: z.string().trim().max(80).optional(), en: z.string().trim().max(80).optional() }),
    cities: z.array(z.string().trim().min(2).max(60)).min(1).max(80),
    feeMinor: z.number().int().min(0).max(1_000_000),
    freeOverMinor: z.number().int().min(0).nullable().default(null),
    minOrderMinor: z.number().int().min(0).default(0),
    extraLeadHours: z.number().int().min(0).max(240).default(0),
    isActive: z.boolean().default(true),
    sortOrder: z.number().int().default(0),
  });

  route(r, svc, { method: "get", path: "/api/v1/admin/zones", summary: "Delivery zones", tags: ["Admin: delivery"], access: "staff", permission: "delivery.edit" }, () =>
    db.deliveryZone.findMany({ orderBy: { sortOrder: "asc" } }),
  );
  route(r, svc, { method: "post", path: "/api/v1/admin/zones", summary: "Add a delivery zone", tags: ["Admin: delivery"], access: "staff", permission: "delivery.edit", body: zoneBody, status: 201 }, async ({ req, body }) => {
    const z1 = await db.deliveryZone.create({ data: { ...body, cities: body.cities.map((c) => c.toLowerCase()) } });
    await audit(svc, req, { action: "zone.create", entity: "DeliveryZone", entityId: z1.id, after: z1 });
    return z1;
  });
  route(r, svc, { method: "put", path: "/api/v1/admin/zones/:id", summary: "Edit a delivery zone", tags: ["Admin: delivery"], access: "staff", permission: "delivery.edit", params: idParams, body: zoneBody }, async ({ req, params, body }) => {
    const before = await db.deliveryZone.findUnique({ where: { id: params.id } });
    if (!before) throw notFound();
    const z1 = await db.deliveryZone.update({ where: { id: params.id }, data: { ...body, cities: body.cities.map((c) => c.toLowerCase()) } });
    await audit(svc, req, { action: "zone.update", entity: "DeliveryZone", entityId: z1.id, before, after: z1 });
    return z1;
  });
  route(r, svc, { method: "delete", path: "/api/v1/admin/zones/:id", summary: "Delete a delivery zone", tags: ["Admin: delivery"], access: "staff", permission: "delivery.edit", params: idParams }, async ({ req, params }) => {
    await db.deliveryZone.delete({ where: { id: params.id } });
    await audit(svc, req, { action: "zone.delete", entity: "DeliveryZone", entityId: params.id });
    return ok;
  });

  const slotBody = z
    .object({
      key: z.string().trim().regex(/^[a-z0-9-]{2,40}$/),
      label: z.object({ ar: z.string().trim().max(60).optional(), he: z.string().trim().max(60).optional(), en: z.string().trim().max(60).optional() }),
      start: z.string().regex(/^\d{2}:\d{2}$/),
      end: z.string().regex(/^\d{2}:\d{2}$/),
      fulfillment: z.enum(["DELIVERY", "PICKUP", "BOTH"]).default("BOTH"),
      maxOrders: z.number().int().min(1).max(1000).nullable().default(null),
      weekdays: z.array(z.number().int().min(0).max(6)).min(1).max(7),
      isActive: z.boolean().default(true),
      sortOrder: z.number().int().default(0),
    })
    .refine((v) => v.start < v.end, { message: "The end must be after the start", path: ["end"] });

  route(r, svc, { method: "get", path: "/api/v1/admin/slots", summary: "Delivery and pickup times", tags: ["Admin: delivery"], access: "staff", permission: ["delivery.edit", "orders.update"] }, () =>
    db.timeSlot.findMany({ orderBy: { sortOrder: "asc" } }),
  );
  route(r, svc, { method: "post", path: "/api/v1/admin/slots", summary: "Add a time", tags: ["Admin: delivery"], access: "staff", permission: "delivery.edit", body: slotBody, status: 201 }, async ({ req, body }) => {
    const s = await db.timeSlot.create({ data: body });
    await audit(svc, req, { action: "slot.create", entity: "TimeSlot", entityId: s.id, after: s });
    return s;
  });
  route(r, svc, { method: "put", path: "/api/v1/admin/slots/:id", summary: "Edit a time", tags: ["Admin: delivery"], access: "staff", permission: "delivery.edit", params: idParams, body: slotBody }, async ({ req, params, body }) => {
    const before = await db.timeSlot.findUnique({ where: { id: params.id } });
    if (!before) throw notFound();
    if (before.key !== body.key && (await db.order.count({ where: { slotKey: before.key } })) > 0) {
      throw badRequest("key_in_use", "Orders use this time's key; keep the key and change the label instead");
    }
    const s = await db.timeSlot.update({ where: { id: params.id }, data: body });
    await audit(svc, req, { action: "slot.update", entity: "TimeSlot", entityId: s.id, before, after: s });
    return s;
  });
  route(r, svc, { method: "delete", path: "/api/v1/admin/slots/:id", summary: "Delete a time (switch it off instead if orders use it)", tags: ["Admin: delivery"], access: "staff", permission: "delivery.edit", params: idParams }, async ({ req, params }) => {
    const s = await db.timeSlot.findUnique({ where: { id: params.id } });
    if (!s) throw notFound();
    if ((await db.order.count({ where: { slotKey: s.key } })) > 0) throw badRequest("in_use", "Orders use this time. Switch it off instead.");
    await db.timeSlot.delete({ where: { id: s.id } });
    await audit(svc, req, { action: "slot.delete", entity: "TimeSlot", entityId: s.id });
    return ok;
  });

  void mediaDto;
  return r;
}

/** Sums the recipe quantities of every confirmed item made on the given days. */
async function ingredientNeeds(svc: Services, days: string[]) {
  const items = await svc.db.orderItem.findMany({
    where: { order: { day: { in: days }, status: { in: ["CONFIRMED", "IN_PRODUCTION", "AWAITING_APPROVAL", "PAID"] } }, productId: { not: null } },
    select: { productId: true, quantity: true, productType: true, name: true },
  });
  const productIds = [...new Set(items.map((i) => i.productId!))];
  const recipes = await svc.db.productIngredient.findMany({ where: { productId: { in: productIds } }, include: { ingredient: true } });
  const totals = new Map<string, { id: string; name: unknown; unit: string; quantity: number }>();
  const missing = new Map<string, { name: unknown; quantity: number }>();
  for (const item of items) {
    const lines = recipes.filter((r) => r.productId === item.productId && r.quantityPerUnit);
    if (lines.length === 0) {
      const m = missing.get(item.productId!) ?? { name: item.name, quantity: 0 };
      m.quantity += item.quantity;
      missing.set(item.productId!, m);
      continue;
    }
    for (const l of lines) {
      const t = totals.get(l.ingredientId) ?? { id: l.ingredientId, name: l.ingredient.name, unit: l.ingredient.unit, quantity: 0 };
      t.quantity += (l.quantityPerUnit ?? 0) * item.quantity;
      totals.set(l.ingredientId, t);
    }
  }
  return {
    ingredients: [...totals.values()].map((t) => ({ ...t, quantity: Math.round(t.quantity * 10) / 10 })).sort((a, b) => b.quantity - a.quantity),
    // Items whose recipe quantities are not entered yet (custom cakes are always listed here).
    withoutRecipe: [...missing.values()],
  };
}
