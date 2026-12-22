import type { CakeAnatomy, LocalizedText } from "@velours/shared";
import type { Media } from "@/components/Media";

/*
 * What the product forms edit. The easy form and the one with every detail work on the same object:
 * going from one to the other loses nothing.
 */

export type Variant = {
  id?: string;
  sku: string | null;
  name: LocalizedText;
  servings: number | null;
  diameterCm: number | null;
  priceMinor: number;
  compareAtMinor: number | null;
  stockQty: number | null;
  capacityUnits: number | null;
  isDefault: boolean;
  isActive: boolean;
};
export type Option = { id?: string; name: LocalizedText; priceMinor: number; color: string | null; allergens: string[]; isActive: boolean };
export type Group = { key: string; name: LocalizedText; kind: "SINGLE" | "MULTI"; required: boolean; options: Option[] };
export type Picture = { mediaId: string; role: string };
export type Form = {
  slug: string;
  type: string;
  status: string;
  name: LocalizedText;
  subtitle: LocalizedText | null;
  description: LocalizedText | null;
  story: LocalizedText | null;
  categoryId: string | null;
  basePriceMinor: number;
  compareAtMinor: number | null;
  flavours: string[];
  anatomy: CakeAnatomy | null;
  servingsText: LocalizedText | null;
  leadTimeHours: number;
  capacityUnits: number;
  stockMode: "MADE_TO_ORDER" | "STOCKED";
  stockQty: number | null;
  allowInscription: boolean;
  inscriptionMaxLength: number;
  allergens: string[];
  mayContain: string[];
  confirmAllergens: boolean;
  isFeatured: boolean;
  isSignature: boolean;
  cardStyle: string | null;
  sortOrder: number;
  seo: { title?: LocalizedText; description?: LocalizedText };
  modelMediaId: string | null;
  variants: Variant[];
  optionGroups: Group[];
  media: Picture[];
  ingredients: { ingredientId: string; quantityPerUnit: number | null }[];
  collectionIds: string[];
  bundleItems: { productId: string; quantity: number }[];
};

/** A product inside a gift box, as the box's editor shows it. */
export type Inside = { id: string; name: LocalizedText; type: string; status: string; basePriceMinor: number; allergens: string[]; mayContain?: string[]; allergensConfirmed: boolean; image: Media | null };

/** What the server sends for one product (only the parts the editors read). */
export type Loaded = Omit<Form, "media" | "ingredients" | "collectionIds" | "bundleItems" | "confirmAllergens"> & {
  id: string;
  isDemo: boolean;
  allergensConfirmedAt: string | null;
  media: { mediaId: string; role: string; media: Media | null }[];
  ingredients: { ingredientId: string; quantityPerUnit: number | null }[];
  collections: { collectionId: string }[];
  bundleItems: { productId: string; quantity: number; product: Inside }[];
};

export const EMPTY: Form = {
  slug: "",
  type: "STANDARD",
  status: "DRAFT",
  name: {},
  subtitle: null,
  description: null,
  story: null,
  categoryId: null,
  basePriceMinor: 0,
  compareAtMinor: null,
  flavours: [],
  anatomy: null,
  servingsText: null,
  leadTimeHours: 24,
  capacityUnits: 1,
  stockMode: "MADE_TO_ORDER",
  stockQty: null,
  allowInscription: false,
  inscriptionMaxLength: 30,
  allergens: [],
  mayContain: [],
  confirmAllergens: false,
  isFeatured: false,
  isSignature: false,
  cardStyle: null,
  sortOrder: 0,
  seo: {},
  modelMediaId: null,
  variants: [],
  optionGroups: [],
  media: [],
  ingredients: [],
  collectionIds: [],
  bundleItems: [],
};

export const newVariant = (v: Partial<Variant> = {}): Variant => ({
  sku: null,
  name: {},
  servings: null,
  diameterCm: null,
  priceMinor: 0,
  compareAtMinor: null,
  stockQty: null,
  capacityUnits: null,
  isDefault: false,
  isActive: true,
  ...v,
});
export const newOption = (o: Partial<Option> = {}): Option => ({ name: {}, priceMinor: 0, color: null, allergens: [], isActive: true, ...o });

/** Only what a form holds, from anything that may hold more or less (the server's answer, a kept draft). */
export function pickForm(p: Record<string, unknown>): Form {
  return Object.fromEntries(Object.entries(EMPTY).map(([k, empty]) => [k, p[k] ?? empty])) as Form;
}

export function fromLoaded(p: Loaded): { form: Form; media: Record<string, Media>; inside: Record<string, Inside> } {
  const media: Record<string, Media> = {};
  for (const m of p.media) if (m.media) media[m.mediaId] = m.media;
  return {
    media,
    inside: Object.fromEntries(p.bundleItems.map((b) => [b.productId, b.product])),
    form: {
      ...pickForm(p as unknown as Record<string, unknown>),
      confirmAllergens: false,
      variants: p.variants.map((v) => ({ id: v.id, sku: v.sku, name: v.name, servings: v.servings, diameterCm: v.diameterCm, priceMinor: v.priceMinor, compareAtMinor: v.compareAtMinor, stockQty: v.stockQty, capacityUnits: v.capacityUnits, isDefault: v.isDefault, isActive: v.isActive })),
      optionGroups: p.optionGroups.map((g) => ({
        key: g.key,
        name: g.name,
        kind: g.kind,
        required: g.required,
        options: g.options.map((o) => ({ id: o.id, name: o.name, priceMinor: o.priceMinor, color: o.color, allergens: o.allergens, isActive: o.isActive })),
      })),
      media: p.media.map((m) => ({ mediaId: m.mediaId, role: m.role })),
      ingredients: p.ingredients.map((i) => ({ ingredientId: i.ingredientId, quantityPerUnit: i.quantityPerUnit })),
      collectionIds: p.collections.map((c) => c.collectionId),
      bundleItems: p.bundleItems.map((b) => ({ productId: b.productId, quantity: b.quantity })),
    },
  };
}

/** Photos that are still on their way have an id of our own until the server gives them theirs. */
const ON_ITS_WAY = "up:";
export const uploadId = (n: string | number) => `${ON_ITS_WAY}${n}`;
export const isUploading = (mediaId: string) => mediaId.startsWith(ON_ITS_WAY);

export const hasText = (t: LocalizedText | null | undefined) => Boolean(t && Object.values(t).some((v) => v?.trim()));
const orNull = (t: LocalizedText | null) => (hasText(t) ? t : null);

/** What is sent to the server: emptied texts as "nothing", and one size marked as the usual one. */
export function toBody(f: Form): Form {
  const usual = Math.max(0, f.variants.findIndex((v) => v.isDefault && v.isActive));
  return {
    ...f,
    subtitle: orNull(f.subtitle),
    description: orNull(f.description),
    story: orNull(f.story),
    servingsText: orNull(f.servingsText),
    anatomy: f.anatomy && (f.anatomy.layers.length || f.anatomy.coating) ? f.anatomy : null,
    media: f.media.filter((m) => !isUploading(m.mediaId)),
    variants: f.variants.map((v, i) => ({ ...v, isDefault: i === usual })),
  };
}

export type Missing = "name" | "price" | "sizeName" | "answers" | "stock";
/** What still has to be filled in: a draft needs a name only, the store needs a price as well. */
export function missing(f: Form, forStore: boolean): Missing[] {
  const out: Missing[] = [];
  if (!hasText(f.name)) out.push("name");
  if (f.variants.some((v) => !hasText(v.name))) out.push("sizeName");
  if (f.optionGroups.some((g) => !hasText(g.name) || g.options.some((o) => !hasText(o.name)))) out.push("answers");
  const free = f.type === "CUSTOM_CAKE" || f.type === "GIFT_CARD";
  const onSale = f.variants.filter((v) => v.isActive).map((v) => v.priceMinor);
  if (forStore && !free && (onSale.length ? onSale : [f.basePriceMinor]).some((n) => !(n > 0))) out.push("price");
  // Not counted yet would show as sold out. A written 0 is meant.
  const counted = f.variants.some((v) => v.isActive) ? f.variants.filter((v) => v.isActive) : [f];
  if (forStore && f.stockMode === "STOCKED" && counted.some((x) => x.stockQty === null)) out.push("stock");
  return out;
}

/** The price a customer sees first: the cheapest size on sale. */
export function priceFrom(f: Pick<Form, "variants" | "basePriceMinor">): { minor: number; more: boolean } {
  const prices = f.variants.filter((v) => v.isActive && v.priceMinor > 0).map((v) => v.priceMinor);
  if (!f.variants.length) return { minor: f.basePriceMinor, more: false };
  return { minor: prices.length ? Math.min(...prices) : 0, more: new Set(prices).size > 1 };
}
