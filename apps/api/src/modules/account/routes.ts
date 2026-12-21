import type { Request } from "express";
import { Router } from "express";
import { z } from "zod";
import { addressSchema, isLocale, loginSchema, localeSchema, nameSchema, passwordSchema, phoneSchema, registerSchema } from "@velours/shared";
import type { Services } from "../../lib/context";
import { shieldOf } from "../../lib/shield";
import { hashPassword, hmac, randomToken, sha256, verifyPassword } from "../../lib/crypto";
import { badRequest, conflict, HttpError, notFound } from "../../lib/errors";
import { idParams, ok, pageQuery, paginate, route } from "../../lib/http";
import { createSession, endSession } from "../../lib/sessions";
import { mergeGuestIntoUser } from "../cart/routes";
import { queueMessage } from "../notifications/outbox";
import { ORDER_INCLUDE, publicOrder } from "../orders/service";

export const MAX_FAILED_LOGINS = 8;
export const LOCK_MINUTES = 15;

/** Token for confirming and leaving the newsletter, derived from the address so it need not be stored. */
export function newsletterToken(secret: string, email: string) {
  return hmac(secret, `newsletter:${email.toLowerCase()}`, "base64url").slice(0, 32);
}

export async function subscribeNewsletter(svc: Services, email: string, locale: string, source: string) {
  const token = newsletterToken(svc.env.appSecret, email);
  const existing = await svc.db.newsletterSubscriber.findUnique({ where: { email } });
  if (existing?.status === "ACTIVE") return;
  await svc.db.newsletterSubscriber.upsert({
    where: { email },
    create: { email, locale, tokenHash: sha256(token), source },
    update: { status: "PENDING", locale, unsubscribedAt: null },
  });
  await queueMessage(svc.db, {
    channel: "EMAIL",
    to: email,
    template: "newsletter_confirm",
    locale,
    payload: { link: `${svc.env.PUBLIC_WEB_URL}/${locale}/newsletter?confirm=${token}&e=${encodeURIComponent(email)}` },
  });
  void svc.jobs.enqueue("outbox:flush");
}

export function me(req: Request) {
  const c = req.ctx.customer;
  return c ? { id: c.id, email: c.email, name: c.name, locale: c.locale } : null;
}

/**
 * Checks a password with lockout after repeated failures. The same work and the same answer are
 * given whether or not the account exists, so the form cannot be used to find out who is a customer.
 */
export async function checkLogin(svc: Services, email: string, password: string, kind: "CUSTOMER" | "STAFF") {
  const user = await svc.db.user.findUnique({ where: { email }, include: { role: true } });
  const now = svc.now();
  if (user?.lockedUntil && user.lockedUntil > now) {
    await verifyPassword(password, null);
    throw new HttpError(429, "locked", "Too many attempts. Try again in a few minutes.");
  }
  const valid = await verifyPassword(password, user?.passwordHash);
  if (!user || !valid || user.kind !== kind || !user.isActive) {
    if (user) {
      const failed = user.failedLogins + 1;
      await svc.db.user.update({
        where: { id: user.id },
        data: {
          failedLogins: failed >= MAX_FAILED_LOGINS ? 0 : failed,
          lockedUntil: failed >= MAX_FAILED_LOGINS ? new Date(now.getTime() + LOCK_MINUTES * 60_000) : user.lockedUntil,
        },
      });
    }
    throw new HttpError(401, "invalid_credentials", "The email or password is not right");
  }
  return user;
}

export function accountRoutes(svc: Services) {
  const r = Router();
  const db = svc.db;

  route(r, svc, { method: "get", path: "/api/v1/auth/me", summary: "The signed-in customer, or null", tags: ["Account"] }, ({ req }) => ({ customer: me(req) }));

  route(
    r,
    svc,
    { method: "post", path: "/api/v1/auth/register", summary: "Create a customer account", tags: ["Account"], limit: "register", body: registerSchema, status: 201 },
    async ({ req, res, body }) => {
      const exists = await db.user.findUnique({ where: { email: body.email }, select: { id: true } });
      if (exists) throw conflict("email_taken", "This email already has an account. Sign in or reset your password.");
      const user = await db.user.create({
        data: {
          email: body.email,
          name: body.name,
          phone: body.phone || null,
          locale: body.locale,
          marketingOptIn: body.marketingOptIn,
          passwordHash: await hashPassword(body.password),
          passwordChangedAt: svc.now(),
        },
      });
      const guest = req.ctx.guestToken;
      await createSession(svc, req, res, user.id, "CUSTOMER");
      await mergeGuestIntoUser(svc, guest, user.id);
      if (body.marketingOptIn) await subscribeNewsletter(svc, user.email, user.locale, "register");
      return { customer: { id: user.id, email: user.email, name: user.name, locale: user.locale } };
    },
  );

  route(r, svc, { method: "post", path: "/api/v1/auth/login", summary: "Sign in", tags: ["Account"], limit: "login", body: loginSchema }, async ({ req, res, body }) => {
    const user = await checkLogin(svc, body.email, body.password, "CUSTOMER").catch(async (err: unknown) => {
      // Many wrong passwords from one address, across accounts too, is somebody guessing.
      await shieldOf(svc).strike(req, "login_failed", { email: body.email });
      throw err;
    });
    await db.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null, lastLoginAt: svc.now() } });
    if (req.ctx.customerSessionId) await endSession(svc, req, res, "CUSTOMER");
    await createSession(svc, req, res, user.id, "CUSTOMER");
    await mergeGuestIntoUser(svc, req.ctx.guestToken, user.id);
    return { customer: { id: user.id, email: user.email, name: user.name, locale: user.locale } };
  });

  route(r, svc, { method: "post", path: "/api/v1/auth/logout", summary: "Sign out", tags: ["Account"] }, async ({ req, res }) => {
    await endSession(svc, req, res, "CUSTOMER");
    return ok;
  });

  route(
    r,
    svc,
    {
      method: "post",
      path: "/api/v1/auth/password/forgot",
      summary: "Email a password reset link (same answer whether or not the address has an account)",
      tags: ["Account"],
      limit: "passwordReset",
      body: z.object({ email: z.string().trim().toLowerCase().email().max(200), locale: localeSchema.default("ar") }),
    },
    async ({ body }) => {
      const user = await db.user.findUnique({ where: { email: body.email } });
      if (user && user.kind === "CUSTOMER" && user.isActive) {
        const token = randomToken(32);
        await db.passwordReset.create({ data: { userId: user.id, tokenHash: sha256(token), expiresAt: new Date(svc.now().getTime() + 3600_000) } });
        const locale = isLocale(user.locale) ? user.locale : body.locale;
        await queueMessage(db, {
          channel: "EMAIL",
          to: user.email,
          template: "password_reset",
          locale,
          payload: { link: `${svc.env.PUBLIC_WEB_URL}/${locale}/account/reset?token=${token}` },
        });
        void svc.jobs.enqueue("outbox:flush");
      }
      return ok;
    },
  );

  route(
    r,
    svc,
    {
      method: "post",
      path: "/api/v1/auth/password/reset",
      summary: "Choose a new password with a reset link",
      tags: ["Account"],
      limit: "passwordReset",
      body: z.object({ token: z.string().min(20).max(100), password: passwordSchema }),
    },
    async ({ req, res, body }) => {
      const reset = await db.passwordReset.findUnique({ where: { tokenHash: sha256(body.token) }, include: { user: true } });
      if (!reset || reset.usedAt || reset.expiresAt < svc.now() || !reset.user.isActive || reset.user.kind !== "CUSTOMER") {
        throw badRequest("reset_invalid", "This link has expired. Ask for a new one.");
      }
      await db.$transaction([
        db.passwordReset.update({ where: { id: reset.id }, data: { usedAt: svc.now() } }),
        db.user.update({
          where: { id: reset.userId },
          data: { passwordHash: await hashPassword(body.password), passwordChangedAt: svc.now(), failedLogins: 0, lockedUntil: null },
        }),
        // Signing out everywhere: whoever knew the old password loses access.
        db.session.updateMany({ where: { userId: reset.userId, revokedAt: null }, data: { revokedAt: svc.now() } }),
      ]);
      await createSession(svc, req, res, reset.userId, "CUSTOMER");
      return ok;
    },
  );

  // ── Signed-in customer ──

  route(r, svc, { method: "get", path: "/api/v1/account", summary: "Profile", tags: ["Account"], access: "customer" }, async ({ req }) => {
    const u = await db.user.findUniqueOrThrow({ where: { id: req.ctx.customer!.id } });
    return { id: u.id, email: u.email, name: u.name, phone: u.phone, locale: u.locale, marketingOptIn: u.marketingOptIn, createdAt: u.createdAt };
  });

  route(
    r,
    svc,
    {
      method: "patch",
      path: "/api/v1/account",
      summary: "Update profile",
      tags: ["Account"],
      access: "customer",
      body: z.object({ name: nameSchema.optional(), phone: phoneSchema.or(z.literal("")).optional(), locale: localeSchema.optional(), marketingOptIn: z.boolean().optional() }),
    },
    async ({ req, body }) => {
      const u = await db.user.update({
        where: { id: req.ctx.customer!.id },
        data: {
          ...(body.name !== undefined ? { name: body.name } : {}),
          ...(body.phone !== undefined ? { phone: body.phone || null } : {}),
          ...(body.locale !== undefined ? { locale: body.locale } : {}),
          ...(body.marketingOptIn !== undefined ? { marketingOptIn: body.marketingOptIn } : {}),
        },
      });
      if (body.marketingOptIn === true) await subscribeNewsletter(svc, u.email, u.locale, "account");
      if (body.marketingOptIn === false) {
        await db.newsletterSubscriber.updateMany({ where: { email: u.email }, data: { status: "UNSUBSCRIBED", unsubscribedAt: svc.now() } });
      }
      return { id: u.id, email: u.email, name: u.name, phone: u.phone, locale: u.locale, marketingOptIn: u.marketingOptIn };
    },
  );

  route(
    r,
    svc,
    {
      method: "post",
      path: "/api/v1/account/password",
      summary: "Change password (signs out other devices)",
      tags: ["Account"],
      access: "customer",
      limit: "login",
      body: z.object({ current: z.string().min(1).max(200), password: passwordSchema }),
    },
    async ({ req, body }) => {
      const u = await db.user.findUniqueOrThrow({ where: { id: req.ctx.customer!.id } });
      if (!(await verifyPassword(body.current, u.passwordHash))) throw badRequest("wrong_password", "Your current password is not right");
      await db.$transaction([
        db.user.update({ where: { id: u.id }, data: { passwordHash: await hashPassword(body.password), passwordChangedAt: svc.now() } }),
        db.session.updateMany({ where: { userId: u.id, revokedAt: null, NOT: { id: req.ctx.customerSessionId } }, data: { revokedAt: svc.now() } }),
      ]);
      return ok;
    },
  );

  route(
    r,
    svc,
    {
      method: "delete",
      path: "/api/v1/account",
      summary: "Close the account and erase personal details (order records are kept for accounting)",
      tags: ["Account"],
      access: "customer",
      limit: "login",
      body: z.object({ password: z.string().min(1).max(200) }),
    },
    async ({ req, res, body }) => {
      const u = await db.user.findUniqueOrThrow({ where: { id: req.ctx.customer!.id } });
      if (!(await verifyPassword(body.password, u.passwordHash))) throw badRequest("wrong_password", "Your password is not right");
      await db.$transaction([
        db.address.deleteMany({ where: { userId: u.id } }),
        db.wishlistItem.deleteMany({ where: { userId: u.id } }),
        db.savedCakeDesign.deleteMany({ where: { userId: u.id } }),
        db.cart.deleteMany({ where: { userId: u.id } }),
        db.newsletterSubscriber.deleteMany({ where: { email: u.email } }),
        db.session.updateMany({ where: { userId: u.id }, data: { revokedAt: svc.now() } }),
        db.user.update({
          where: { id: u.id },
          data: { email: `closed-${u.id}@invalid.local`, name: "Closed account", phone: null, passwordHash: null, isActive: false, marketingOptIn: false },
        }),
      ]);
      await endSession(svc, req, res, "CUSTOMER");
      return ok;
    },
  );

  // Addresses
  route(r, svc, { method: "get", path: "/api/v1/account/addresses", summary: "Saved addresses", tags: ["Account"], access: "customer" }, ({ req }) =>
    db.address.findMany({ where: { userId: req.ctx.customer!.id }, orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }] }),
  );

  const addressBody = addressSchema.extend({ isDefault: z.boolean().optional().default(false) });

  route(
    r,
    svc,
    { method: "post", path: "/api/v1/account/addresses", summary: "Save an address", tags: ["Account"], access: "customer", body: addressBody, status: 201 },
    async ({ req, body }) => {
      const userId = req.ctx.customer!.id;
      const count = await db.address.count({ where: { userId } });
      if (count >= 10) throw badRequest("too_many_addresses", "You can keep up to 10 addresses");
      const isDefault = body.isDefault || count === 0;
      return db.$transaction(async (tx) => {
        if (isDefault) await tx.address.updateMany({ where: { userId }, data: { isDefault: false } });
        return tx.address.create({ data: { ...body, userId, isDefault } });
      });
    },
  );

  route(
    r,
    svc,
    { method: "put", path: "/api/v1/account/addresses/:id", summary: "Edit an address", tags: ["Account"], access: "customer", params: idParams, body: addressBody },
    async ({ req, params, body }) => {
      const userId = req.ctx.customer!.id;
      const found = await db.address.findFirst({ where: { id: params.id, userId } });
      if (!found) throw notFound();
      return db.$transaction(async (tx) => {
        if (body.isDefault) await tx.address.updateMany({ where: { userId }, data: { isDefault: false } });
        return tx.address.update({ where: { id: found.id }, data: { ...body, isDefault: body.isDefault || found.isDefault } });
      });
    },
  );

  route(r, svc, { method: "delete", path: "/api/v1/account/addresses/:id", summary: "Delete an address", tags: ["Account"], access: "customer", params: idParams }, async ({ req, params }) => {
    const n = await db.address.deleteMany({ where: { id: params.id, userId: req.ctx.customer!.id } });
    if (n.count === 0) throw notFound();
    return ok;
  });

  // Orders
  route(r, svc, { method: "get", path: "/api/v1/account/orders", summary: "Order history", tags: ["Account"], access: "customer", query: pageQuery }, async ({ req, query }) => {
    const where = { userId: req.ctx.customer!.id, NOT: { status: "EXPIRED" as const } };
    const [rows, total] = await Promise.all([
      db.order.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        include: { items: { select: { name: true, quantity: true, imageKey: true, productType: true } } },
      }),
      db.order.count({ where }),
    ]);
    return paginate(
      rows.map((o) => ({
        number: o.number,
        status: o.status,
        paymentStatus: o.paymentStatus,
        fulfillment: o.fulfillment,
        day: o.day,
        slotLabel: o.slotLabel,
        totalMinor: o.totalMinor,
        currency: o.currency,
        createdAt: o.createdAt,
        trackingToken: o.trackingToken,
        items: o.items.map((i) => ({ name: i.name, quantity: i.quantity, productType: i.productType, imageUrl: i.imageKey ? svc.storage.publicUrl(i.imageKey) : null })),
      })),
      total,
      query.page,
      query.pageSize,
    );
  });

  route(
    r,
    svc,
    { method: "get", path: "/api/v1/account/orders/:number", summary: "One order from the history", tags: ["Account"], access: "customer", params: z.object({ number: z.string().max(30) }) },
    async ({ req, params }) => {
      const order = await db.order.findFirst({ where: { number: params.number.toUpperCase(), userId: req.ctx.customer!.id }, include: ORDER_INCLUDE });
      if (!order) throw notFound();
      return publicOrder(order, svc.storage);
    },
  );

  return r;
}
