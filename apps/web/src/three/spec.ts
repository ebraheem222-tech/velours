import type { CakeAnatomy, CakePreviewSpec, LayerKind } from "@velours/shared";

/*
 * Everything the 3D scenes draw is described by a CakeSpec: a set of tiers made of layers, a
 * coating, toppings and a few extras. Specs are built from a product's recipe layers (anatomy), from
 * the cake builder's preview, or for assortments (cookies, boxes) from the product's category.
 * Units: 1 = 10 cm.
 */

export type Outline = "round" | "square" | "heart" | "hexagon" | "loaf";
export type CoatingKind = "glaze" | "velvet" | "buttercream" | "fondant" | "naked" | "ganache";

export interface SpecLayer {
  kind: LayerKind | "cream";
  color: string;
  h: number;
}

export interface SpecTier {
  outline: Outline;
  radius: number;
  layers: SpecLayer[];
  coating: { kind: CoatingKind; color: string; t: number } | null;
}

export interface SpecTopping {
  model: string;
  color?: string;
  count: number;
}

export type Assortment = "cupcakes" | "macarons" | "doughnuts" | "brownies" | "cookies" | "baklava" | "maamoul" | "truffles" | "box" | "table" | "domes";

export interface CakeSpec {
  form: "cake" | "dome" | "tart" | "assortment";
  assortment?: Assortment;
  tiers: SpecTier[];
  toppings: SpecTopping[];
  drip: string | null;
  dusting: string | null;
  candles: { model: string; count: number } | null;
  inscription: string;
  decorColor: string;
  /** Colours for assortments (shells, glazes, fillings). */
  palette: string[];
  /** The recipe's outside finish colour, when it has one (cupcake icing, doughnut glaze). */
  coatColor?: string;
  /** For assortments made of small cakes (domes): the recipe of one piece. */
  piece?: SpecTier;
  metal: boolean;
}

const COATINGS: CoatingKind[] = ["glaze", "velvet", "buttercream", "fondant", "naked", "ganache"];

const TOPPING_MODELS: Record<string, SpecTopping> = {
  "gold-leaf": { model: "goldleaf", count: 7 },
  raspberries: { model: "raspberry", count: 10 },
  berries: { model: "berries", count: 12 },
  strawberries: { model: "strawberry", count: 7 },
  pistachios: { model: "pistachio", count: 40 },
  hazelnuts: { model: "hazelnut", count: 9 },
  coconut: { model: "coconut", count: 50 },
  sprinkles: { model: "sprinkles", count: 90 },
  crumbs: { model: "crumbs", count: 60 },
  "sugar-flowers": { model: "flower", count: 6, color: "#EBCBD1" },
  flowers: { model: "flower", count: 6, color: "#F2CFD7" },
  halva: { model: "halva", count: 18 },
  clementine: { model: "clementine", count: 6 },
  cocoa: { model: "cocoa", count: 0 },
  candles: { model: "candle", count: 3 },
};

/** Spec for a catalogue product. */
export function productSpec(p: { slug: string; anatomy: CakeAnatomy | null; category?: { slug: string } | null; flavours: string[] }): CakeSpec {
  const a = p.anatomy;
  const cat = p.category?.slug ?? "";
  const base: CakeSpec = { form: "cake", tiers: [], toppings: [], drip: null, dusting: null, candles: null, inscription: "", decorColor: "#C9A15B", palette: [], metal: false };

  const assortment = assortmentFor(p.slug, cat, a);
  if (assortment) {
    const piece: SpecTier | undefined =
      assortment === "domes" && a
        ? { outline: "round", radius: 0.78, layers: a.layers.map((l) => ({ kind: l.kind, color: l.color, h: (l.mm / 100) * 1.3 })), coating: a.coating ? { kind: (COATINGS.includes(a.coating.kind as CoatingKind) ? a.coating.kind : "glaze") as CoatingKind, color: a.coating.color, t: 0.02 } : null }
        : undefined;
    return {
      ...base,
      form: "assortment",
      assortment,
      palette: paletteFor(p, a),
      coatColor: a?.coating?.color,
      piece,
      toppings: (a?.toppings ?? []).map((t) => TOPPING_MODELS[t]).filter((t): t is SpecTopping => Boolean(t)),
    };
  }
  if (!a) return { ...base, form: "assortment", assortment: "box", palette: paletteFor(p, null) };

  // Heights are drawn a little taller than life (×1.3) so the layers read at card size.
  const lift = a.shape === "tart" ? 1 : a.shape === "loaf" ? 2.1 : 1.3;
  const layers: SpecLayer[] = a.layers.map((l) => ({ kind: l.kind, color: l.color, h: (l.mm / 100) * lift }));
  const coat = a.coating && COATINGS.includes(a.coating.kind as CoatingKind) ? { kind: a.coating.kind as CoatingKind, color: a.coating.color, t: Math.max(0.012, Math.min(0.06, a.coating.mm / 100)) } : null;
  const outline: Outline = a.shape === "square" ? "square" : a.shape === "heart" ? "heart" : a.shape === "loaf" ? "loaf" : "round";
  const tall = layers.reduce((s, l) => s + l.h, 0) > 0.75;
  const radius = a.shape === "tart" ? 1.05 : a.shape === "dome" ? 0.78 : a.shape === "loaf" ? 0.5 : tall ? 0.82 : 0.9;
  const toppings: SpecTopping[] = [];
  let drip: string | null = null;
  let dusting: string | null = null;
  let candles: CakeSpec["candles"] = null;
  for (const t of a.toppings ?? []) {
    if (t === "caramel-drip") drip = "#A8621F";
    else if (t === "cocoa") dusting = "#3B2116";
    else if (t === "candles") candles = { model: "classic", count: 3 };
    else if (TOPPING_MODELS[t]) toppings.push(TOPPING_MODELS[t]!);
  }
  // Wedding cakes are drawn as three tiers of the same recipe.
  const tiers: SpecTier[] =
    cat === "wedding-cakes"
      ? [0.95, 0.7, 0.47].map((r, i) => ({ outline, radius: r, layers: layers.map((l) => ({ ...l, h: l.h * (1 - i * 0.08) })), coating: coat }))
      : [{ outline, radius, layers, coating: coat }];
  return {
    ...base,
    form: a.shape === "dome" ? "dome" : a.shape === "tart" ? "tart" : "cake",
    tiers,
    toppings,
    drip,
    dusting,
    candles,
    metal: toppings.some((t) => t.model === "goldleaf"),
  };
}

function assortmentFor(slug: string, cat: string, a: CakeAnatomy | null): Assortment | null {
  if (cat === "cupcakes") return "cupcakes";
  if (cat === "macarons" || slug.includes("macaron")) return "macarons";
  if (cat === "doughnuts") return "doughnuts";
  if (cat === "brownies") return "brownies";
  if (cat === "cookies") return "cookies";
  if (slug.includes("baklava")) return "baklava";
  if (slug.includes("maamoul")) return "maamoul";
  if (slug.includes("truffle")) return "truffles";
  if (cat === "celebration-packages") return "table";
  if (!a && (cat === "gift-boxes" || cat === "dessert-boxes")) return "box";
  if (a?.shape === "piece") return "cupcakes";
  if (a?.shape === "dome" && (cat === "dessert-boxes" || cat === "gift-boxes")) return "domes";
  return null;
}

const FLAVOUR_TONES: Record<string, string> = {
  "dark-chocolate": "#3A2016",
  "milk-chocolate": "#7B4A2C",
  vanilla: "#EAD9B0",
  pistachio: "#A7B96A",
  strawberry: "#D9475A",
  raspberry: "#B0213A",
  caramel: "#B87333",
  coconut: "#F3EEE4",
  hazelnut: "#9B6B3D",
  coffee: "#6F4A33",
  lemon: "#F0D45C",
  "red-velvet": "#8E1F2C",
};

function paletteFor(p: { flavours: string[] }, a: CakeAnatomy | null): string[] {
  const fromLayers = a ? [...a.layers.map((l) => l.color), ...(a.coating ? [a.coating.color] : [])] : [];
  const fromFlavours = p.flavours.map((f) => FLAVOUR_TONES[f]).filter((c): c is string => Boolean(c));
  const all = [...fromLayers, ...fromFlavours];
  return all.length > 0 ? all : ["#E9B7BE", "#3A2016", "#A7B96A", "#F0D45C"];
}

/** Spec from the cake builder's preview. */
export function builderSpec(pv: CakePreviewSpec, outlineHint: string): CakeSpec {
  const outline: Outline = (["round", "square", "heart", "hexagon"] as const).includes(outlineHint as never) ? (outlineHint as Outline) : "round";
  const material = (COATINGS as string[]).includes(pv.frostingMaterial) ? (pv.frostingMaterial as CoatingKind) : "buttercream";
  const maxD = Math.max(...pv.tiers.map((t) => t.diameterCm), 15);
  // Keep the whole cake about the same size on screen; tiers keep their proportions.
  const k = 1.9 / maxD;
  const tiers: SpecTier[] = pv.tiers.map((t) => {
    const tierH = t.heightCm * k;
    const sponge = { kind: "sponge" as const, color: pv.spongeColor, h: tierH * 0.27 };
    const fill = { kind: "confit" as const, color: pv.fillingColor, h: tierH * 0.08 };
    return {
      outline,
      radius: (t.diameterCm * k) / 2,
      layers: [sponge, fill, { ...sponge }, { ...fill }, { ...sponge }],
      coating: { kind: material, color: pv.frostingColor, t: material === "naked" ? 0.012 : 0.025 },
    };
  });
  const toppings: SpecTopping[] = [];
  let drip: string | null = null;
  for (const tp of pv.toppings) {
    if (tp.model === "drip") drip = "#3A1F14";
    else toppings.push({ model: tp.model, color: tp.color === "#ffffff" ? undefined : tp.color, count: tp.count });
  }
  return {
    form: "cake",
    tiers,
    toppings,
    drip,
    dusting: null,
    candles: pv.candles.model !== "none" && pv.candles.count > 0 ? pv.candles : pv.candles.model === "sparklers" || pv.candles.model === "number" ? { model: pv.candles.model, count: Math.max(1, pv.candles.count) } : null,
    inscription: pv.inscription,
    decorColor: pv.decorColor,
    palette: [],
    metal: /^#(c9a15b|bfc3c7)$/i.test(pv.decorColor),
  };
}

export function specHeight(spec: CakeSpec): number {
  if (spec.form === "assortment") return 0.6;
  return spec.tiers.reduce((s, t) => s + t.layers.reduce((a, l) => a + l.h, 0) + (t.coating?.t ?? 0), 0);
}
