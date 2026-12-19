import {
  cakeConfigSchema,
  includedTax,
  mergeAllergens,
  percentOf,
  quoteCake,
  type BuilderCatalog,
  type CakeConfig,
  type LocalizedText,
} from "@velours/shared";
import type { Services } from "../../lib/context";
import { sha256 } from "../../lib/crypto";
import type { Db, Tx } from "../../lib/db";
import { getSetting } from "../../lib/settings";
import { loadBuilderCatalog } from "../builder/catalog";
import { mediaDto } from "../catalog/serialize";

/**
 * The single price calculation used by the cart page, the checkout summary and order placement.
 * Prices always come from the database; what the browser sends is only a list of choices.
 */
export interface CartItemInput {
  id: string;
  productId: string;
  variantId: string | null;
  quantity: number;
  options: unknown;
  inscription: string;
  cake: unknown;
}

export type LineProblem =
  | "unavailable"
  | "out_of_stock"
  | "invalid_options"
  | "invalid_cake"
  | "inscription_not_allowed"
  | "inscription_too_long";

export interface PricedLine {
  id: string;
  productId: string;
  slug: string;
  type: string;
  categoryId: string | null;
  collectionIds: string[];
  name: LocalizedText;
  variantId: string | null;
  variantName: LocalizedText | null;
  image: ReturnType<typeof mediaDto>;
  imageKey: string | null;
  quantity: number;
  unitPriceMinor: number;
  lineTotalMinor: number;
  promotionMinor: number;
  options: { group: LocalizedText; name: LocalizedText; priceMinor: number }[];
  inscription: string;
  cake: { config: CakeConfig; lines: { name: LocalizedText; amountMinor: number }[]; servings: number } | null;
  capacityUnits: number;
  leadTimeHours: number;
  allergens: string[];
  stockMode: string;
  problem: LineProblem | null;
}

export interface CartTotals {
  currency: string;
  lines: PricedLine[];
  subtotalMinor: number;
  promotionMinor: number;
  coupon: { code: string; discountMinor: number; freeDelivery: boolean } | null;
  couponError: string | null;
  deliveryFeeMinor: number;
  giftCards: { code: string; last4: string; appliedMinor: number; balanceMinor: number }[];
  giftCardErrors: string[];
  giftCardMinor: number;
  taxMinor: number;
  taxIncluded: boolean;
  totalMinor: number;
  capacityUnits: number;
  leadTimeHours: number;
  hasProblems: boolean;
  requiresApproval: boolean;
}

export interface PricingContext {
  zoneId?: string | null;
  fulfillment?: "DELIVERY" | "PICKUP" | null;
  couponCode?: string | null;
  giftCardCodes?: string[];
  email?: string | null;
}

export function normalizeGiftCode(code: string) {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export async function priceItems(svc: Services, db: Db | Tx, items: CartItemInput[], ctx: PricingContext = {}): Promise<CartTotals> {
  const store = await getSetting(db, "store");
  const tax = await getSetting(db, "tax");
  const now = svc.now();
  const productIds = [...new Set(items.map((i) => i.productId))];
  const products = await db.product.findMany({
    where: { id: { in: productIds } },
    include: {
      variants: true,
      optionGroups: { include: { options: true } },
      media: { include: { media: true }, orderBy: { sortOrder: "asc" } },
      collections: { select: { collectionId: true } },
    },
  });
  const byId = new Map(products.map((p) => [p.id, p]));
  let builder: BuilderCatalog | null = null;

  const lines: PricedLine[] = [];
  for (const item of items) {
    const p = byId.get(item.productId);
    const hero = p?.media.find((m) => m.role === "HERO") ?? p?.media[0];
    const base: PricedLine = {
      id: item.id,
      productId: item.productId,
      slug: p?.slug ?? "",
      type: p?.type ?? "STANDARD",
      categoryId: p?.categoryId ?? null,
      collectionIds: p?.collections.map((c) => c.collectionId) ?? [],
      name: (p?.name as LocalizedText) ?? { en: "Unavailable item" },
      variantId: item.variantId,
      variantName: null,
      image: hero ? mediaDto(svc.storage, hero.media) : null,
      imageKey: hero?.media.storageKey ?? null,
      quantity: item.quantity,
      unitPriceMinor: 0,
      lineTotalMinor: 0,
      promotionMinor: 0,
      options: [],
      inscription: item.inscription ?? "",
      cake: null,
      capacityUnits: 0,
      leadTimeHours: p?.leadTimeHours ?? 0,
      allergens: [],
      stockMode: p?.stockMode ?? "MADE_TO_ORDER",
      problem: null,
    };
    if (!p || p.status !== "ACTIVE") {
      lines.push({ ...base, problem: "unavailable" });
      continue;
    }

    if (p.type === "CUSTOM_CAKE") {
      const parsed = cakeConfigSchema.safeParse(item.cake);
      builder ??= await loadBuilderCatalog(db);
      const quote = parsed.success ? quoteCake(parsed.data, builder) : null;
      if (!parsed.success || !quote || !quote.ok) {
        lines.push({ ...base, problem: "invalid_cake" });
        continue;
      }
      const unit = p.basePriceMinor + quote.totalMinor;
      lines.push({
        ...base,
        unitPriceMinor: unit,
        lineTotalMinor: unit * item.quantity,
        inscription: parsed.data.inscription,
        cake: {
          config: parsed.data,
          lines: quote.lines.map((l) => ({ name: l.name, amountMinor: l.amountMinor })),
          servings: quote.servings,
        },
        capacityUnits: quote.capacityUnits * item.quantity,
        leadTimeHours: Math.max(p.leadTimeHours, quote.leadTimeHours),
        allergens: mergeAllergens(p.allergens, quote.allergens),
      });
      continue;
    }

    let problem: LineProblem | null = null;
    const activeVariants = p.variants.filter((v) => v.isActive);
    const variant = item.variantId ? activeVariants.find((v) => v.id === item.variantId) : activeVariants.find((v) => v.isDefault) ?? activeVariants[0];
    if (activeVariants.length > 0 && !variant) problem = "unavailable";
    if (item.variantId && !variant) problem = "unavailable";

    // Options chosen against the product's option groups.
    const chosen = (item.options && typeof item.options === "object" ? item.options : {}) as Record<string, string | string[]>;
    const optionLines: PricedLine["options"] = [];
    const optionAllergens: string[][] = [];
    for (const g of p.optionGroups) {
      const raw = chosen[g.key];
      const ids = raw === undefined ? [] : Array.isArray(raw) ? raw : [raw];
      if (g.required && ids.length === 0) problem ??= "invalid_options";
      if (g.kind === "SINGLE" && ids.length > 1) problem ??= "invalid_options";
      for (const oid of ids) {
        const o = g.options.find((x) => x.id === oid && x.isActive);
        if (!o) {
          problem ??= "invalid_options";
          continue;
        }
        optionLines.push({ group: g.name as LocalizedText, name: o.name as LocalizedText, priceMinor: o.priceMinor });
        optionAllergens.push(o.allergens);
      }
    }
    for (const key of Object.keys(chosen)) {
      if (!p.optionGroups.some((g) => g.key === key)) problem ??= "invalid_options";
    }
    if (item.inscription && !p.allowInscription) problem ??= "inscription_not_allowed";
    if (item.inscription && item.inscription.length > p.inscriptionMaxLength) problem ??= "inscription_too_long";

    if (p.stockMode === "STOCKED") {
      const stock = variant?.stockQty ?? p.stockQty ?? 0;
      if (stock < item.quantity) problem ??= "out_of_stock";
    }

    const unit = (variant?.priceMinor ?? p.basePriceMinor) + optionLines.reduce((s, o) => s + o.priceMinor, 0);
    lines.push({
      ...base,
      variantName: (variant?.name as LocalizedText) ?? null,
      variantId: variant?.id ?? null,
      unitPriceMinor: unit,
      lineTotalMinor: unit * item.quantity,
      options: optionLines,
      capacityUnits: (variant?.capacityUnits ?? p.capacityUnits) * item.quantity,
      allergens: mergeAllergens(p.allergens, ...optionAllergens),
      problem,
    });
  }

  // Automatic promotions: the best one per line.
  const promos = await db.promotion.findMany({
    where: {
      isActive: true,
      AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gte: now } }] }],
    },
  });
  for (const line of lines) {
    if (line.problem) continue;
    let best = 0;
    for (const pr of promos) {
      const hit =
        (pr.kind === "PERCENT_PRODUCTS" && pr.targetIds.includes(line.productId)) ||
        (pr.kind === "PERCENT_CATEGORY" && line.categoryId !== null && pr.targetIds.includes(line.categoryId)) ||
        (pr.kind === "PERCENT_COLLECTION" && line.collectionIds.some((c) => pr.targetIds.includes(c)));
      if (hit) best = Math.max(best, Math.min(90, pr.value));
    }
    line.promotionMinor = percentOf(line.lineTotalMinor, best);
  }

  const valid = lines.filter((l) => !l.problem);
  const subtotalMinor = valid.reduce((s, l) => s + l.lineTotalMinor, 0);
  const promotionMinor = valid.reduce((s, l) => s + l.promotionMinor, 0);
  const afterPromo = subtotalMinor - promotionMinor;

  // Coupon.
  let coupon: CartTotals["coupon"] = null;
  let couponError: string | null = null;
  if (ctx.couponCode) {
    const c = await db.coupon.findUnique({ where: { code: ctx.couponCode.toUpperCase() } });
    if (!c || !c.isActive) couponError = "coupon_not_found";
    else if ((c.startsAt && c.startsAt > now) || (c.endsAt && c.endsAt < now)) couponError = "coupon_expired";
    else if (c.usageLimit !== null && c.usedCount >= c.usageLimit) couponError = "coupon_used_up";
    else if (afterPromo < c.minSubtotalMinor) couponError = "coupon_minimum";
    else {
      if (c.perCustomerLimit !== null && ctx.email) {
        const used = await db.couponRedemption.count({ where: { couponId: c.id, email: ctx.email.toLowerCase() } });
        if (used >= c.perCustomerLimit) couponError = "coupon_already_used";
      }
      if (!couponError) {
        const scoped = c.productIds.length > 0 || c.categoryIds.length > 0;
        const eligible = valid
          .filter((l) => !scoped || c.productIds.includes(l.productId) || (l.categoryId && c.categoryIds.includes(l.categoryId)))
          .reduce((s, l) => s + l.lineTotalMinor - l.promotionMinor, 0);
        if (scoped && eligible === 0) couponError = "coupon_not_applicable";
        else {
          let discount = 0;
          if (c.kind === "PERCENT") discount = percentOf(eligible, Math.min(100, c.value));
          if (c.kind === "FIXED") discount = Math.min(c.value, eligible);
          if (c.maxDiscountMinor !== null) discount = Math.min(discount, c.maxDiscountMinor);
          coupon = { code: c.code, discountMinor: discount, freeDelivery: c.kind === "FREE_DELIVERY" };
        }
      }
    }
  }
  const afterDiscount = afterPromo - (coupon?.discountMinor ?? 0);

  // Delivery fee.
  let deliveryFeeMinor = 0;
  if (ctx.fulfillment === "DELIVERY" && ctx.zoneId) {
    const zone = await db.deliveryZone.findUnique({ where: { id: ctx.zoneId } });
    if (zone && zone.isActive) {
      const free = coupon?.freeDelivery || (zone.freeOverMinor !== null && afterDiscount >= zone.freeOverMinor);
      deliveryFeeMinor = free ? 0 : zone.feeMinor;
    }
  }

  const taxable = afterDiscount + deliveryFeeMinor;
  let taxMinor = 0;
  let addedTax = 0;
  if (tax.enabled && tax.ratePercent > 0) {
    if (tax.pricesIncludeTax) taxMinor = includedTax(taxable, tax.ratePercent);
    else addedTax = taxMinor = percentOf(taxable, tax.ratePercent);
  }
  let due = taxable + addedTax;

  // Gift cards pay part or all of what is left.
  const giftCards: CartTotals["giftCards"] = [];
  const giftCardErrors: string[] = [];
  for (const raw of ctx.giftCardCodes ?? []) {
    const code = normalizeGiftCode(raw);
    const card = await db.giftCard.findUnique({ where: { codeHash: sha256(code) } });
    if (!card || !card.isActive || (card.expiresAt && card.expiresAt < now) || card.currency !== store.currency) {
      giftCardErrors.push(code.slice(-4));
      continue;
    }
    if (card.balanceMinor <= 0 || due <= 0) continue;
    const applied = Math.min(card.balanceMinor, due);
    due -= applied;
    giftCards.push({ code, last4: card.last4, appliedMinor: applied, balanceMinor: card.balanceMinor });
  }
  const giftCardMinor = giftCards.reduce((s, g) => s + g.appliedMinor, 0);

  return {
    currency: store.currency,
    lines,
    subtotalMinor,
    promotionMinor,
    coupon,
    couponError,
    deliveryFeeMinor,
    giftCards,
    giftCardErrors,
    giftCardMinor,
    taxMinor,
    taxIncluded: tax.pricesIncludeTax,
    totalMinor: due,
    capacityUnits: valid.reduce((s, l) => s + l.capacityUnits, 0),
    leadTimeHours: valid.reduce((m, l) => Math.max(m, l.leadTimeHours), 0),
    hasProblems: lines.some((l) => l.problem),
    requiresApproval: valid.some((l) => l.type === "CUSTOM_CAKE"),
  };
}
