import { MULTI_GROUPS, quoteCake, SINGLE_GROUPS, type BuilderCatalog, type BuilderGroup, type BuilderOption, type CakeConfig, type CakeQuote, type MultiGroup } from "@velours/shared";

/** Sizes that can be a tier, smallest first. */
export function sizeOptions(cat: BuilderCatalog): BuilderOption[] {
  return cat.options.filter((o) => o.group === "size" && o.active && o.size).sort((a, b) => a.size!.diameterCm - b.size!.diameterCm);
}

export function groupOptions(cat: BuilderCatalog, g: BuilderGroup): BuilderOption[] {
  return cat.options.filter((o) => o.group === g && o.active).sort((a, b) => a.sortOrder - b.sortOrder);
}

export function multiLimit(cat: BuilderCatalog, g: MultiGroup): number {
  return g === "topping" ? cat.settings.maxToppings : g === "fruit" ? cat.settings.maxFruits : cat.settings.maxChocolates;
}

/** A starting cake: the first choice in each group, a medium bottom tier, one tier. */
export function defaultConfig(cat: BuilderCatalog): CakeConfig {
  const first = (g: BuilderGroup) => groupOptions(cat, g)[0]?.key ?? "";
  const sizes = sizeOptions(cat);
  return {
    shape: first("shape"),
    size: sizes[Math.min(1, sizes.length - 1)]?.key ?? "",
    tiers: 1,
    sponge: first("sponge"),
    filling: first("filling"),
    frosting: first("frosting"),
    color: first("color"),
    decorColor: first("decorColor"),
    topping: [],
    fruit: [],
    chocolate: [],
    candles: first("candles"),
    occasion: first("occasion"),
    packaging: first("packaging"),
    inscription: "",
    instructions: "",
    referenceImageId: null,
  };
}

/** The tier counts the chosen options allow. */
export function tierRange(c: CakeConfig, cat: BuilderCatalog): { min: number; max: number } {
  const byKey = new Map(cat.options.map((o) => [o.key, o]));
  const chosen = [...SINGLE_GROUPS.map((g) => byKey.get(c[g])), ...MULTI_GROUPS.flatMap((g) => c[g].map((k) => byKey.get(k)))];
  let min = 1;
  let max = cat.settings.maxTiers;
  for (const o of chosen) {
    if (o?.rules?.minTiers) min = Math.max(min, o.rules.minTiers);
    if (o?.rules?.maxTiers) max = Math.min(max, o.rules.maxTiers);
  }
  return { min, max };
}

/**
 * Keep a design possible after a change: fit the tier count to what the options allow, grow the
 * bottom tier when there are more tiers than smaller sizes, and drop choices that no longer exist.
 */
export function normalize(c: CakeConfig, cat: BuilderCatalog): CakeConfig {
  const known = new Set(cat.options.filter((o) => o.active).map((o) => o.key));
  const base = defaultConfig(cat);
  const next: CakeConfig = { ...c };
  for (const g of SINGLE_GROUPS) if (!known.has(next[g])) next[g] = base[g];
  for (const g of MULTI_GROUPS) next[g] = [...new Set(next[g].filter((k) => known.has(k)))].slice(0, multiLimit(cat, g));
  const { min, max } = tierRange(next, cat);
  if (min <= max) next.tiers = Math.min(max, Math.max(min, next.tiers));
  const sizes = sizeOptions(cat);
  const i = sizes.findIndex((s) => s.key === next.size);
  if (i < next.tiers - 1 && sizes.length) next.size = sizes[Math.min(sizes.length - 1, next.tiers - 1)]!.key;
  if (!cat.settings.allowReferenceImage) next.referenceImageId = null;
  return next;
}

export type OptionState = { disabled: boolean; reason?: { code: "with" | "shape" | "limit" | "small"; other?: string } };

/** Whether choosing (or adding) an option would make the design impossible, and why. */
export function optionState(c: CakeConfig, cat: BuilderCatalog, o: BuilderOption): OptionState {
  const g = o.group;
  let alt: CakeConfig;
  if ((MULTI_GROUPS as readonly string[]).includes(g)) {
    const list = c[g as MultiGroup];
    if (list.includes(o.key)) return { disabled: false };
    if (list.length >= multiLimit(cat, g as MultiGroup)) return { disabled: true, reason: { code: "limit" } };
    alt = { ...c, [g]: [...list, o.key] };
  } else {
    alt = { ...c, [g]: o.key };
  }
  const q = quoteCake(normalize(alt, cat), cat);
  if (q.ok) return { disabled: false };
  const mine = q.errors.find((e) => e.keys?.includes(o.key) && (e.code === "incompatible" || e.code === "shape_not_allowed"));
  if (!mine) return { disabled: false };
  if (mine.code === "shape_not_allowed") return { disabled: true, reason: { code: "shape" } };
  return { disabled: true, reason: { code: "with", other: mine.keys?.find((k) => k !== o.key) } };
}

/** What an option adds to the price of this cake (its own share, at the current servings and tiers). */
export function optionCost(o: BuilderOption, q: CakeQuote): number {
  if (!q.ok) return o.priceMinor;
  return o.priceMinor + o.perServingMinor * q.servings + o.perTierMinor * q.tiers.length;
}
