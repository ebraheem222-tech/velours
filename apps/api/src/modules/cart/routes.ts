import type { Request, Response } from "express";
import { Router } from "express";
import { z } from "zod";
import { cartLineSchema, couponCodeSchema, dayKeySchema, giftCardCodeSchema } from "@velours/shared";
import type { Services } from "../../lib/context";
import { randomToken, sha256 } from "../../lib/crypto";
import { badRequest, notFound } from "../../lib/errors";
import { idParams, route } from "../../lib/http";
import { ensureGuestToken } from "../../lib/sessions";
import { activePromotions, discountFor } from "../catalog/promotions";
import { productCard, productInclude } from "../catalog/serialize";
import { findCart } from "../orders/service";
import { normalizeGiftCode, priceItems } from "./pricing";

const MAX_LINES = 30;

export async function getOrCreateCart(svc: Services, req: Request, res: Response) {
  const existing = await findCart(svc, req);
  if (existing) return existing;
  if (req.ctx.customer) {
    return svc.db.cart.create({ data: { token: randomToken(24), userId: req.ctx.customer.id }, include: { items: true } });
  }
  const token = ensureGuestToken(svc, req, res);
  return svc.db.cart.upsert({ where: { token }, create: { token }, update: {}, include: { items: true } });
}

const pricingQuery = z.object({
  fulfillment: z.enum(["DELIVERY", "PICKUP"]).optional(),
  zoneId: z.string().max(64).optional(),
});

export async function cartView(svc: Services, req: Request, ctx: z.infer<typeof pricingQuery> = {}) {
  const cart = await findCart(svc, req);
  if (!cart) {
    return { id: null, preferredDay: null, couponCode: null, ...(await priceItems(svc, svc.db, [], {})), count: 0 };
  }
  const totals = await priceItems(svc, svc.db, cart.items, {
    ...ctx,
    couponCode: cart.couponCode,
    giftCardCodes: cart.giftCardCodes,
    email: req.ctx.customer?.email,
  });
  return {
    id: cart.id,
    preferredDay: cart.preferredDay,
    couponCode: cart.couponCode,
    ...totals,
    // Allergen lists are shown on product pages only after the kitchen confirms them, so the bag
    // carries none; internal keys stay on the server.
    lines: totals.lines.map(({ allergens: _a, imageKey: _k, categoryId: _c, collectionIds: _cl, ...line }) => line),
    giftCards: totals.giftCards.map((g) => ({ last4: g.last4, appliedMinor: g.appliedMinor, balanceMinor: g.balanceMinor })),
    count: cart.items.reduce((s, i) => s + i.quantity, 0),
  };
}

/** Moves a visitor's bag, wishlist and saved designs into their account when they sign in. */
export async function mergeGuestIntoUser(svc: Services, guestToken: string | undefined, userId: string) {
  if (!guestToken) return;
  const db = svc.db;
  const guestCart = await db.cart.findUnique({ where: { token: guestToken }, include: { items: true } });
  if (guestCart && guestCart.userId === null && guestCart.items.length > 0) {
    const userCart = await db.cart.findUnique({ where: { userId } });
    if (userCart) {
      await db.cartItem.updateMany({ where: { cartId: guestCart.id }, data: { cartId: userCart.id } });
      await db.cart.delete({ where: { id: guestCart.id } });
    } else {
      await db.cart.update({ where: { id: guestCart.id }, data: { userId, token: randomToken(24) } });
    }
  }
  const wish = await db.wishlistItem.findMany({ where: { guestToken } });
  for (const w of wish) {
    await db.wishlistItem.upsert({
      where: { userId_productId: { userId, productId: w.productId } },
      create: { userId, productId: w.productId },
      update: {},
    });
  }
  await db.wishlistItem.deleteMany({ where: { guestToken } });
  await db.savedCakeDesign.updateMany({ where: { guestToken, userId: null }, data: { userId, guestToken: null } });
}

export function cartRoutes(svc: Services) {
  const r = Router();
  const db = svc.db;

  route(r, svc, { method: "get", path: "/api/v1/cart", summary: "The bag with prices, discounts and totals", tags: ["Cart"], limit: "cart", query: pricingQuery }, async ({ req, query }) =>
    cartView(svc, req, query),
  );

  route(
    r,
    svc,
    { method: "post", path: "/api/v1/cart/items", summary: "Add an item to the bag", tags: ["Cart"], limit: "cart", body: cartLineSchema, status: 201 },
    async ({ req, res, body }) => {
      const product = await db.product.findFirst({ where: { id: body.productId, status: "ACTIVE" } });
      if (!product) throw notFound("product_unavailable", "This item is not available");
      if (product.type === "CUSTOM_CAKE" && !body.cake) throw badRequest("cake_required", "Design the cake first");
      // Validate the line before storing it, so the bag never holds something that cannot be priced.
      const check = await priceItems(svc, db, [
        { id: "check", productId: body.productId, variantId: body.variantId ?? null, quantity: body.quantity, options: body.options, inscription: body.inscription ?? "", cake: body.cake ?? null },
      ]);
      const problem = check.lines[0]?.problem;
      if (problem) throw badRequest(problem, "This choice is not available");
      const cart = await getOrCreateCart(svc, req, res);
      if (cart.items.length >= MAX_LINES) throw badRequest("cart_full", "Your bag is full");
      // Same product with the same choices: add to the quantity instead of a new line.
      const same = body.cake
        ? undefined
        : cart.items.find(
            (i) =>
              i.productId === body.productId &&
              (i.variantId ?? null) === (body.variantId ?? check.lines[0]?.variantId ?? null) &&
              JSON.stringify(i.options) === JSON.stringify(body.options) &&
              i.inscription === (body.inscription ?? ""),
          );
      if (same) {
        await db.cartItem.update({ where: { id: same.id }, data: { quantity: Math.min(50, same.quantity + body.quantity) } });
      } else {
        await db.cartItem.create({
          data: {
            cartId: cart.id,
            productId: body.productId,
            variantId: body.variantId ?? check.lines[0]?.variantId ?? null,
            quantity: body.quantity,
            options: body.options as never,
            inscription: body.inscription ?? "",
            cake: (body.cake ?? undefined) as never,
          },
        });
      }
      return cartView(svc, req);
    },
  );

  route(
    r,
    svc,
    { method: "patch", path: "/api/v1/cart/items/:id", summary: "Change the quantity of a bag line", tags: ["Cart"], limit: "cart", params: idParams, body: z.object({ quantity: z.number().int().min(1).max(50) }) },
    async ({ req, params, body }) => {
      const cart = await findCart(svc, req);
      const item = cart?.items.find((i) => i.id === params.id);
      if (!cart || !item) throw notFound();
      await db.cartItem.update({ where: { id: item.id }, data: { quantity: body.quantity } });
      return cartView(svc, req);
    },
  );

  route(r, svc, { method: "delete", path: "/api/v1/cart/items/:id", summary: "Remove a bag line", tags: ["Cart"], limit: "cart", params: idParams }, async ({ req, params }) => {
    const cart = await findCart(svc, req);
    if (!cart || !cart.items.some((i) => i.id === params.id)) throw notFound();
    await db.cartItem.delete({ where: { id: params.id } });
    return cartView(svc, req);
  });

  route(
    r,
    svc,
    { method: "post", path: "/api/v1/cart/coupon", summary: "Apply a discount code", tags: ["Cart"], limit: "forms", body: z.object({ code: couponCodeSchema }) },
    async ({ req, res, body }) => {
      const cart = await getOrCreateCart(svc, req, res);
      const totals = await priceItems(svc, db, cart.items, { couponCode: body.code, email: req.ctx.customer?.email });
      if (totals.couponError) throw badRequest(totals.couponError, "This code cannot be used");
      await db.cart.update({ where: { id: cart.id }, data: { couponCode: body.code } });
      return cartView(svc, req);
    },
  );

  route(r, svc, { method: "delete", path: "/api/v1/cart/coupon", summary: "Remove the discount code", tags: ["Cart"] }, async ({ req }) => {
    const cart = await findCart(svc, req);
    if (cart) await db.cart.update({ where: { id: cart.id }, data: { couponCode: null } });
    return cartView(svc, req);
  });

  route(
    r,
    svc,
    { method: "post", path: "/api/v1/cart/gift-cards", summary: "Use a gift card", tags: ["Cart"], limit: "forms", body: z.object({ code: giftCardCodeSchema }) },
    async ({ req, res, body }) => {
      const code = normalizeGiftCode(body.code);
      const card = await db.giftCard.findUnique({ where: { codeHash: sha256(code) } });
      if (!card || !card.isActive || card.balanceMinor <= 0 || (card.expiresAt && card.expiresAt < svc.now())) {
        throw badRequest("gift_card_invalid", "This gift card cannot be used");
      }
      const cart = await getOrCreateCart(svc, req, res);
      if (!cart.giftCardCodes.includes(code)) {
        await db.cart.update({ where: { id: cart.id }, data: { giftCardCodes: [...cart.giftCardCodes, code].slice(-3) } });
      }
      return cartView(svc, req);
    },
  );

  route(
    r,
    svc,
    { method: "delete", path: "/api/v1/cart/gift-cards/:last4", summary: "Stop using a gift card", tags: ["Cart"], params: z.object({ last4: z.string().regex(/^[A-Z0-9]{4}$/) }) },
    async ({ req, params }) => {
      const cart = await findCart(svc, req);
      if (cart) await db.cart.update({ where: { id: cart.id }, data: { giftCardCodes: cart.giftCardCodes.filter((c) => !c.endsWith(params.last4)) } });
      return cartView(svc, req);
    },
  );

  route(
    r,
    svc,
    { method: "put", path: "/api/v1/cart/day", summary: "Remember the preferred delivery or pickup day", tags: ["Cart"], body: z.object({ day: dayKeySchema.nullable() }) },
    async ({ req, res, body }) => {
      const cart = await getOrCreateCart(svc, req, res);
      await db.cart.update({ where: { id: cart.id }, data: { preferredDay: body.day } });
      return { ok: true };
    },
  );

  // ── Wishlist ──
  const owner = (req: Request) => (req.ctx.customer ? { userId: req.ctx.customer.id } : req.ctx.guestToken ? { guestToken: req.ctx.guestToken } : null);

  route(r, svc, { method: "get", path: "/api/v1/wishlist", summary: "Saved products", tags: ["Wishlist"] }, async ({ req }) => {
    const who = owner(req);
    if (!who) return [];
    const rows = await db.wishlistItem.findMany({
      where: who,
      orderBy: { createdAt: "desc" },
      include: { product: { include: { ...productInclude, collections: { select: { collectionId: true } } } } },
    });
    const promos = await activePromotions(db, svc.now());
    return rows.map((w) => productCard(svc.storage, w.product, discountFor(w.product, promos)));
  });

  route(
    r,
    svc,
    { method: "post", path: "/api/v1/wishlist", summary: "Save a product", tags: ["Wishlist"], limit: "cart", body: z.object({ productId: z.string().max(64) }), status: 201 },
    async ({ req, res, body }) => {
      const product = await db.product.findFirst({ where: { id: body.productId, status: "ACTIVE" }, select: { id: true } });
      if (!product) throw notFound();
      if (req.ctx.customer) {
        await db.wishlistItem.upsert({
          where: { userId_productId: { userId: req.ctx.customer.id, productId: product.id } },
          create: { userId: req.ctx.customer.id, productId: product.id },
          update: {},
        });
      } else {
        const token = ensureGuestToken(svc, req, res);
        await db.wishlistItem.upsert({
          where: { guestToken_productId: { guestToken: token, productId: product.id } },
          create: { guestToken: token, productId: product.id },
          update: {},
        });
      }
      return { ok: true };
    },
  );

  route(
    r,
    svc,
    { method: "delete", path: "/api/v1/wishlist/:productId", summary: "Remove a saved product", tags: ["Wishlist"], params: z.object({ productId: z.string().max(64) }) },
    async ({ req, params }) => {
      const who = owner(req);
      if (who) await db.wishlistItem.deleteMany({ where: { ...who, productId: params.productId } });
      return { ok: true };
    },
  );

  return r;
}
