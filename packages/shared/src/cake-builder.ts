import { z } from "zod";
import { mergeAllergens, type AllergenKey } from "./allergens";
import type { LocalizedText } from "./locales";

/**
 * Custom cake builder: catalogue types, the configuration a customer submits, validation rules and
 * the price calculation. The browser runs this for the live price; the API runs the very same code
 * against the catalogue in the database and only trusts its own result.
 */
export const SINGLE_GROUPS = [
  "shape",
  "size",
  "sponge",
  "filling",
  "frosting",
  "color",
  "decorColor",
  "candles",
  "occasion",
  "packaging",
] as const;
export const MULTI_GROUPS = ["topping", "fruit", "chocolate"] as const;
export const BUILDER_GROUPS = [...SINGLE_GROUPS, ...MULTI_GROUPS] as const;
export type SingleGroup = (typeof SINGLE_GROUPS)[number];
export type MultiGroup = (typeof MULTI_GROUPS)[number];
export type BuilderGroup = (typeof BUILDER_GROUPS)[number];

export interface BuilderOption {
  id: string;
  group: BuilderGroup;
  key: string;
  name: LocalizedText;
  description?: LocalizedText | null;
  active: boolean;
  sortOrder: number;
  /** Added once per cake. */
  priceMinor: number;
  /** Added per serving (premium sponges, fillings, the base price of a shape). */
  perServingMinor: number;
  /** Added per tier (decorations repeated on every tier). */
  perTierMinor: number;
  leadTimeHours: number;
  capacityUnits: number;
  allergens: AllergenKey[];
  /** Swatch and material colour. */
  color?: string | null;
  /** Hints for the 3D preview, e.g. { material: "velvet" } or { model: "raspberry", count: 9 }. */
  render?: Record<string, string | number | boolean> | null;
  rules?: {
    minTiers?: number;
    maxTiers?: number;
    /** Only allowed with these shapes. */
    shapes?: string[];
    /** Cannot be combined with these option keys. */
    excludes?: string[];
  } | null;
  /** Sizes only: diameter of a tier of this size and the servings it gives. */
  size?: { diameterCm: number; servings: number } | null;
}

export interface BuilderSettings {
  currency: string;
  basePerServingMinor: number;
  tierStructureMinor: number;
  inscriptionMinor: number;
  inscriptionMaxLength: number;
  minLeadTimeHours: number;
  extraLeadHoursPerTierAbove2: number;
  maxTiers: number;
  maxToppings: number;
  maxFruits: number;
  maxChocolates: number;
  servingsPerCapacityUnit: number;
  allowReferenceImage: boolean;
}

export const DEFAULT_BUILDER_SETTINGS: BuilderSettings = {
  currency: "ILS",
  basePerServingMinor: 0,
  tierStructureMinor: 6000,
  inscriptionMinor: 1500,
  inscriptionMaxLength: 40,
  minLeadTimeHours: 48,
  extraLeadHoursPerTierAbove2: 24,
  maxTiers: 4,
  maxToppings: 4,
  maxFruits: 3,
  maxChocolates: 3,
  servingsPerCapacityUnit: 10,
  allowReferenceImage: true,
};

export interface BuilderCatalog {
  settings: BuilderSettings;
  options: BuilderOption[];
}

export const cakeConfigSchema = z.object({
  shape: z.string().min(1).max(40),
  size: z.string().min(1).max(40),
  tiers: z.number().int().min(1).max(6),
  sponge: z.string().min(1).max(40),
  filling: z.string().min(1).max(40),
  frosting: z.string().min(1).max(40),
  color: z.string().min(1).max(40),
  decorColor: z.string().min(1).max(40),
  topping: z.array(z.string().max(40)).max(10).default([]),
  fruit: z.array(z.string().max(40)).max(10).default([]),
  chocolate: z.array(z.string().max(40)).max(10).default([]),
  candles: z.string().min(1).max(40),
  occasion: z.string().min(1).max(40),
  packaging: z.string().min(1).max(40),
  inscription: z.string().trim().max(80).default(""),
  instructions: z.string().trim().max(1000).default(""),
  referenceImageId: z.string().max(64).optional().nullable(),
});
export type CakeConfig = z.infer<typeof cakeConfigSchema>;

export type QuoteErrorCode =
  | "unknown_option"
  | "inactive_option"
  | "wrong_group"
  | "too_many"
  | "duplicate"
  | "tiers_out_of_range"
  | "size_too_small_for_tiers"
  | "shape_not_allowed"
  | "incompatible"
  | "inscription_too_long"
  | "inscription_characters"
  | "reference_not_allowed";

export interface QuoteError {
  field: string;
  code: QuoteErrorCode;
  /** Option keys involved, for messages such as "X cannot be combined with Y". */
  keys?: string[];
}

export interface QuoteLine {
  group: BuilderGroup | "base" | "tiers" | "inscription";
  key: string;
  name: LocalizedText;
  amountMinor: number;
}

export interface TierSize {
  key: string;
  diameterCm: number;
  servings: number;
}

export type CakeQuote =
  | {
      ok: true;
      totalMinor: number;
      lines: QuoteLine[];
      servings: number;
      tiers: TierSize[];
      leadTimeHours: number;
      capacityUnits: number;
      allergens: AllergenKey[];
    }
  | { ok: false; errors: QuoteError[] };

const INSCRIPTION_OK = /^[\p{L}\p{M}\p{N} .,!?'"&+\-:♥]*$/u;

function optionCost(o: BuilderOption, servings: number, tiers: number): number {
  return o.priceMinor + o.perServingMinor * servings + o.perTierMinor * tiers;
}

/** Validate a configuration and price it. Pure: the same inputs always give the same quote. */
export function quoteCake(config: CakeConfig, catalog: BuilderCatalog): CakeQuote {
  const { settings } = catalog;
  const errors: QuoteError[] = [];
  const byKey = new Map(catalog.options.map((o) => [o.key, o]));

  const pick = (group: BuilderGroup, key: string, field: string): BuilderOption | undefined => {
    const o = byKey.get(key);
    if (!o) {
      errors.push({ field, code: "unknown_option", keys: [key] });
      return undefined;
    }
    if (o.group !== group) {
      errors.push({ field, code: "wrong_group", keys: [key] });
      return undefined;
    }
    if (!o.active) {
      errors.push({ field, code: "inactive_option", keys: [key] });
      return undefined;
    }
    return o;
  };

  const singles = {} as Record<SingleGroup, BuilderOption | undefined>;
  for (const g of SINGLE_GROUPS) singles[g] = pick(g, config[g], g);

  const limits: Record<MultiGroup, number> = {
    topping: settings.maxToppings,
    fruit: settings.maxFruits,
    chocolate: settings.maxChocolates,
  };
  const multis: BuilderOption[] = [];
  for (const g of MULTI_GROUPS) {
    const keys = config[g];
    if (keys.length > limits[g]) errors.push({ field: g, code: "too_many" });
    if (new Set(keys).size !== keys.length) errors.push({ field: g, code: "duplicate" });
    for (const k of new Set(keys)) {
      const o = pick(g, k, g);
      if (o) multis.push(o);
    }
  }

  const chosen = [...Object.values(singles).filter((o): o is BuilderOption => Boolean(o)), ...multis];

  // Tiers: global limit, then every chosen option's own limits.
  let minTiers = 1;
  let maxTiers = settings.maxTiers;
  for (const o of chosen) {
    if (o.rules?.minTiers) minTiers = Math.max(minTiers, o.rules.minTiers);
    if (o.rules?.maxTiers) maxTiers = Math.min(maxTiers, o.rules.maxTiers);
  }
  if (config.tiers < minTiers || config.tiers > maxTiers) {
    errors.push({ field: "tiers", code: "tiers_out_of_range", keys: [String(minTiers), String(maxTiers)] });
  }

  // Shapes and incompatibilities.
  for (const o of chosen) {
    if (o.rules?.shapes && o.rules.shapes.length > 0 && !o.rules.shapes.includes(config.shape)) {
      errors.push({ field: o.group, code: "shape_not_allowed", keys: [o.key, config.shape] });
    }
    for (const other of o.rules?.excludes ?? []) {
      if (chosen.some((c) => c.key === other)) {
        const pair = [o.key, other].sort();
        if (!errors.some((e) => e.code === "incompatible" && e.keys?.join() === pair.join())) {
          errors.push({ field: o.group, code: "incompatible", keys: pair });
        }
      }
    }
  }

  // Tier sizes: the bottom tier is the chosen size, each tier above it is the next smaller size.
  const sizes = catalog.options
    .filter((o) => o.group === "size" && o.active && o.size)
    .sort((a, b) => a.size!.diameterCm - b.size!.diameterCm);
  const tierSizes: TierSize[] = [];
  const base = singles.size;
  if (base?.size) {
    const i = sizes.findIndex((s) => s.key === base.key);
    if (i - (config.tiers - 1) < 0) {
      errors.push({ field: "size", code: "size_too_small_for_tiers" });
    } else {
      for (let t = 0; t < config.tiers; t++) {
        const s = sizes[i - t]!;
        tierSizes.push({ key: s.key, diameterCm: s.size!.diameterCm, servings: s.size!.servings });
      }
    }
  }

  if (config.inscription.length > settings.inscriptionMaxLength) {
    errors.push({ field: "inscription", code: "inscription_too_long", keys: [String(settings.inscriptionMaxLength)] });
  } else if (!INSCRIPTION_OK.test(config.inscription)) {
    errors.push({ field: "inscription", code: "inscription_characters" });
  }
  if (config.referenceImageId && !settings.allowReferenceImage) {
    errors.push({ field: "referenceImageId", code: "reference_not_allowed" });
  }

  if (errors.length > 0) return { ok: false, errors };

  const servings = tierSizes.reduce((s, t) => s + t.servings, 0);
  const tiers = config.tiers;
  const lines: QuoteLine[] = [];

  const shape = singles.shape!;
  lines.push({
    group: "base",
    key: shape.key,
    name: shape.name,
    amountMinor: settings.basePerServingMinor * servings + optionCost(shape, servings, tiers),
  });
  for (const o of chosen) {
    if (o.group === "shape") continue;
    const amount = optionCost(o, servings, tiers);
    if (amount !== 0) lines.push({ group: o.group, key: o.key, name: o.name, amountMinor: amount });
  }
  if (tiers > 1 && settings.tierStructureMinor > 0) {
    lines.push({
      group: "tiers",
      key: "structure",
      name: { en: "Tier supports and boards", ar: "دعامات وقواعد الطبقات", he: "תמיכות ומגשים לקומות" },
      amountMinor: settings.tierStructureMinor * (tiers - 1),
    });
  }
  if (config.inscription.length > 0 && settings.inscriptionMinor > 0) {
    lines.push({
      group: "inscription",
      key: "inscription",
      name: { en: "Piped inscription", ar: "كتابة على الكعكة", he: "כיתוב על העוגה" },
      amountMinor: settings.inscriptionMinor,
    });
  }

  const totalMinor = lines.reduce((s, l) => s + l.amountMinor, 0);
  const leadTimeHours =
    Math.max(settings.minLeadTimeHours, ...chosen.map((o) => o.leadTimeHours)) +
    Math.max(0, tiers - 2) * settings.extraLeadHoursPerTierAbove2;
  const capacityUnits =
    Math.ceil(servings / Math.max(1, settings.servingsPerCapacityUnit)) +
    chosen.reduce((s, o) => s + o.capacityUnits, 0) +
    (tiers - 1);

  return {
    ok: true,
    totalMinor,
    lines,
    servings,
    tiers: tierSizes,
    leadTimeHours,
    capacityUnits,
    allergens: mergeAllergens(...chosen.map((o) => o.allergens)),
  };
}

/** What the 3D preview needs: geometry and colours only, never prices. */
export interface CakePreviewSpec {
  shape: string;
  tiers: { diameterCm: number; heightCm: number }[];
  frostingColor: string;
  frostingMaterial: string;
  decorColor: string;
  spongeColor: string;
  fillingColor: string;
  toppings: { key: string; model: string; color: string; count: number }[];
  inscription: string;
  candles: { model: string; count: number };
}

export function previewSpec(config: CakeConfig, catalog: BuilderCatalog): CakePreviewSpec {
  const byKey = new Map(catalog.options.map((o) => [o.key, o]));
  const get = (k: string) => byKey.get(k);
  const sizes = catalog.options
    .filter((o) => o.group === "size" && o.active && o.size)
    .sort((a, b) => a.size!.diameterCm - b.size!.diameterCm);
  const baseIndex = Math.max(0, sizes.findIndex((s) => s.key === config.size));
  const tiers: CakePreviewSpec["tiers"] = [];
  for (let t = 0; t < config.tiers; t++) {
    const s = sizes[Math.max(0, baseIndex - t)];
    tiers.push({ diameterCm: s?.size?.diameterCm ?? 18, heightCm: 10 });
  }
  const frosting = get(config.frosting);
  const decorations = [...config.topping, ...config.fruit, ...config.chocolate]
    .map((k) => get(k))
    .filter((o): o is BuilderOption => Boolean(o))
    .map((o) => ({
      key: o.key,
      model: String(o.render?.model ?? o.key),
      color: o.color ?? "#ffffff",
      count: Number(o.render?.count ?? 6),
    }));
  const candles = get(config.candles);
  return {
    shape: config.shape,
    tiers,
    frostingColor: get(config.color)?.color ?? "#f3e7d8",
    frostingMaterial: String(frosting?.render?.material ?? "buttercream"),
    decorColor: get(config.decorColor)?.color ?? "#c9a35e",
    spongeColor: get(config.sponge)?.color ?? "#e8cf9c",
    fillingColor: get(config.filling)?.color ?? "#f2dede",
    toppings: decorations,
    inscription: config.inscription,
    candles: { model: String(candles?.render?.model ?? "none"), count: Number(candles?.render?.count ?? 0) },
  };
}
