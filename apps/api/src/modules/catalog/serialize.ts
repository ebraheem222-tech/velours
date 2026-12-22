import type { LocalizedText } from "@velours/shared";
import type { Storage } from "../../lib/storage";

/** Shapes sent to the storefront. Never includes cost data, internal notes or staff details. */
export interface MediaDto {
  id: string;
  kind: string;
  url: string;
  width: number | null;
  height: number | null;
  alt: LocalizedText | null;
  blur: string | null;
  transparent: boolean;
  sources: { type: string; srcSet: string }[];
  /** Videos only: the file's type, for the browser to pick what it can play. */
  mime?: string;
}

interface MediaRow {
  id: string;
  kind: string;
  storageKey: string;
  mime?: string;
  width: number | null;
  height: number | null;
  alt: unknown;
  variants: unknown;
  blurDataUrl: string | null;
  transparent: boolean;
  isPrivate?: boolean;
}

export function mediaDto(storage: Storage, m: MediaRow | null | undefined): MediaDto | null {
  if (!m || m.isPrivate) return null;
  const variants = (Array.isArray(m.variants) ? m.variants : []) as { format: string; width: number; key: string }[];
  const byFormat = (f: string) =>
    variants
      .filter((v) => v.format === f)
      .sort((a, b) => a.width - b.width)
      .map((v) => `${storage.publicUrl(v.key)} ${v.width}w`)
      .join(", ");
  const sources = (["avif", "webp"] as const)
    .map((f) => ({ type: `image/${f}`, srcSet: byFormat(f) }))
    .filter((s) => s.srcSet.length > 0);
  return {
    id: m.id,
    kind: m.kind,
    url: storage.publicUrl(m.storageKey),
    width: m.width,
    height: m.height,
    alt: (m.alt as LocalizedText) ?? null,
    blur: m.blurDataUrl,
    transparent: m.transparent,
    sources,
    ...(m.kind === "VIDEO" && m.mime ? { mime: m.mime } : {}),
  };
}

type ProductRow = {
  id: string;
  slug: string;
  type: string;
  status: string;
  name: unknown;
  subtitle: unknown;
  description?: unknown;
  story?: unknown;
  basePriceMinor: number;
  compareAtMinor: number | null;
  flavours: string[];
  anatomy: unknown;
  servingsText: unknown;
  leadTimeHours: number;
  stockMode: string;
  stockQty: number | null;
  allowInscription: boolean;
  inscriptionMaxLength: number;
  allergens: string[];
  mayContain: string[];
  allergensConfirmedAt: Date | null;
  isFeatured: boolean;
  isSignature: boolean;
  cardStyle: string | null;
  ratingAvg: number;
  ratingCount: number;
  isDemo: boolean;
  seo?: unknown;
  category?: { id: string; slug: string; name: unknown } | null;
  media?: { role: string; sortOrder: number; media: MediaRow }[];
  variants?: {
    id: string;
    name: unknown;
    servings: number | null;
    diameterCm: number | null;
    priceMinor: number;
    compareAtMinor: number | null;
    stockQty: number | null;
    isDefault: boolean;
    isActive: boolean;
    sortOrder: number;
  }[];
  optionGroups?: {
    id: string;
    key: string;
    name: unknown;
    kind: string;
    required: boolean;
    sortOrder: number;
    options: { id: string; name: unknown; priceMinor: number; color: string | null; allergens: string[]; isActive: boolean; sortOrder: number }[];
  }[];
  ingredients?: { sortOrder: number; ingredient: { id: string; name: unknown; allergens: string[] } }[];
  bundleItems?: { quantity: number; product: { slug: string; status: string; name: unknown; media: { media: MediaRow }[] } }[];
};

/** How many there are to sell. With sizes, each has its own number: the product's own is not counted down. */
export const stockLeft = (p: { stockQty: number | null; variants: { stockQty: number | null }[] }) =>
  p.variants.length ? p.variants.reduce((n, v) => n + (v.stockQty ?? p.stockQty ?? 0), 0) : (p.stockQty ?? 0);

export function productCard(storage: Storage, p: ProductRow, discountPercent = 0) {
  const media = [...(p.media ?? [])].sort((a, b) => a.sortOrder - b.sortOrder);
  const hero = media.find((m) => m.role === "HERO") ?? media[0];
  const hover = media.find((m) => m.role === "HOVER") ?? media.find((m) => m !== hero && m.media.kind === "IMAGE");
  const variants = (p.variants ?? []).filter((v) => v.isActive).sort((a, b) => a.sortOrder - b.sortOrder);
  const prices = variants.length > 0 ? variants.map((v) => v.priceMinor) : [p.basePriceMinor];
  const fromMinor = Math.min(...prices);
  const left = stockLeft({ stockQty: p.stockQty, variants });
  const available = p.status === "ACTIVE" && (p.stockMode !== "STOCKED" || left > 0);
  return {
    id: p.id,
    slug: p.slug,
    type: p.type,
    name: p.name as LocalizedText,
    subtitle: (p.subtitle as LocalizedText) ?? null,
    category: p.category ? { id: p.category.id, slug: p.category.slug, name: p.category.name as LocalizedText } : null,
    priceFromMinor: fromMinor,
    salePriceFromMinor: discountPercent > 0 ? Math.round(fromMinor * (1 - discountPercent / 100)) : null,
    compareAtMinor: p.compareAtMinor,
    hasRange: new Set(prices).size > 1,
    sizes: variants.map((v) => ({ id: v.id, name: v.name as LocalizedText, servings: v.servings, priceMinor: v.priceMinor })),
    flavours: p.flavours,
    anatomy: p.anatomy ?? null,
    servingsText: (p.servingsText as LocalizedText) ?? null,
    leadTimeHours: p.leadTimeHours,
    available,
    lowStock: p.stockMode === "STOCKED" && left > 0 && left <= 5,
    allergens: p.allergensConfirmedAt ? p.allergens : null,
    allergensConfirmed: Boolean(p.allergensConfirmedAt),
    isFeatured: p.isFeatured,
    isSignature: p.isSignature,
    cardStyle: p.cardStyle,
    rating: p.ratingCount > 0 ? { average: Math.round(p.ratingAvg * 10) / 10, count: p.ratingCount } : null,
    image: hero ? mediaDto(storage, hero.media) : null,
    hoverImage: hover ? mediaDto(storage, hover.media) : null,
    isDemo: p.isDemo,
  };
}

export function productDetail(storage: Storage, p: ProductRow, discountPercent = 0) {
  const card = productCard(storage, p, discountPercent);
  const media = [...(p.media ?? [])].sort((a, b) => a.sortOrder - b.sortOrder);
  return {
    ...card,
    description: (p.description as LocalizedText) ?? null,
    story: (p.story as LocalizedText) ?? null,
    discountPercent,
    gallery: media.map((m) => mediaDto(storage, m.media)).filter(Boolean),
    variants: (p.variants ?? [])
      .filter((v) => v.isActive)
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((v) => ({
        id: v.id,
        name: v.name as LocalizedText,
        servings: v.servings,
        diameterCm: v.diameterCm,
        priceMinor: v.priceMinor,
        compareAtMinor: v.compareAtMinor,
        isDefault: v.isDefault,
        inStock: p.stockMode !== "STOCKED" || (v.stockQty ?? p.stockQty ?? 0) > 0,
      })),
    optionGroups: (p.optionGroups ?? [])
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((g) => ({
        id: g.id,
        key: g.key,
        name: g.name as LocalizedText,
        kind: g.kind,
        required: g.required,
        options: g.options
          .filter((o) => o.isActive)
          .sort((a, b) => a.sortOrder - b.sortOrder)
          .map((o) => ({ id: o.id, name: o.name as LocalizedText, priceMinor: o.priceMinor, color: o.color })),
      })),
    ingredients: (p.ingredients ?? [])
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((i) => ({ id: i.ingredient.id, name: i.ingredient.name as LocalizedText })),
    /** What a gift box or package holds. Something no longer sold by itself is still in the box: it only has no page. */
    contents: (p.bundleItems ?? []).map((b) => ({
      slug: b.product.status === "ACTIVE" ? b.product.slug : null,
      name: b.product.name as LocalizedText,
      quantity: b.quantity,
      image: mediaDto(storage, b.product.media[0]?.media),
    })),
    mayContain: p.allergensConfirmedAt ? p.mayContain : null,
    allowInscription: p.allowInscription,
    inscriptionMaxLength: p.inscriptionMaxLength,
    seo: (p.seo as { title?: LocalizedText; description?: LocalizedText } | null) ?? null,
  };
}

export const productInclude = {
  category: { select: { id: true, slug: true, name: true } },
  media: { include: { media: true }, orderBy: { sortOrder: "asc" as const } },
  variants: { orderBy: { sortOrder: "asc" as const } },
};

export const productDetailInclude = {
  ...productInclude,
  optionGroups: { include: { options: true } },
  ingredients: { include: { ingredient: { select: { id: true, name: true, allergens: true } } } },
  bundleItems: { select: { quantity: true, product: { select: { slug: true, status: true, name: true, media: { where: { media: { kind: "IMAGE" as const } }, orderBy: { sortOrder: "asc" as const }, take: 1, include: { media: true } } } } } },
};
