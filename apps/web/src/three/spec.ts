import type { CakeAnatomy, CakePreviewSpec, LayerKind } from "@velours/shared";

/*
 * Everything the 3D scenes draw is described by a CakeSpec: a set of tiers made of layers, a
 * coating, toppings and a few extras. Specs are built from a product's recipe layers (anatomy), from
 * the cake builder's preview, or for assortments (cookies, boxes) from the product's category.
 * Units: 1 = 10 cm.
 */

export type Outline = "round" | "square" | "heart" | "hexagon" | "loaf";
/** "burnt" is the dark skin of a Basque cheesecake. */
export type CoatingKind = "glaze" | "velvet" | "buttercream" | "fondant" | "naked" | "ganache" | "burnt";

export interface SpecLayer {
  /** "kataifi" is the shredded pastry on a knafeh. */
  kind: LayerKind | "kataifi";
  color: string;
  h: number;
}

export interface SpecTier {
  outline: Outline;
  radius: number;
  layers: SpecLayer[];
  coating: { kind: CoatingKind; color: string; t: number } | null;
}

/**
 * Where decorations lie: gathered in a crescent on the far left, in an even ring, along the rim,
 * strewn all over, pressed onto the foot of the cake, or one piece at the back or in the middle.
 */
export type Where = "crescent" | "ring" | "rim" | "all" | "foot" | "back" | "middle";

export interface SpecTopping {
  model: string;
  color?: string;
  count: number;
  /** Overrides where this kind usually lies. */
  where?: Where;
  /** Larger or smaller than usual (1 = as usual). */
  size?: number;
}

/** A still life that is not a product: one flavour's ingredients, or one piece by itself. */
export type StillLife = { flavour: string } | { piece: string; color?: string } | { prop: string };

export type Assortment = "still" | "cupcakes" | "macarons" | "doughnuts" | "brownies" | "cookies" | "baklava" | "maamoul" | "truffles" | "box" | "table" | "engagement" | "domes";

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
  still?: StillLife;
  /** The camera stands as it would for a cake of this height and radius. */
  frame?: { height: number; radius: number };
  /** Stands on a gold cake card. */
  board?: boolean;
}

const COATINGS: CoatingKind[] = ["glaze", "velvet", "buttercream", "fondant", "naked", "ganache"];

const top = (model: string, count: number, more: Partial<SpecTopping> = {}): SpecTopping => ({ model, count, ...more });

/** Single decorations by their name in the recipe. Several names together are composed by `garnish`. */
const TOPPING_MODELS: Record<string, SpecTopping> = {
  "gold-leaf": top("goldleaf", 9),
  raspberries: top("raspberry", 12),
  berries: top("raspberry", 9),
  blackberries: top("blackberry", 8),
  blueberries: top("blueberry", 16),
  strawberries: top("strawberry", 6),
  cherries: top("cherry", 7),
  figs: top("fig", 5),
  lime: top("lime", 4),
  pistachios: top("pistachio", 170),
  hazelnuts: top("hazelnut", 12),
  chestnuts: top("chestnut", 5),
  coconut: top("coconut", 300),
  sprinkles: top("sprinkles", 240),
  crumbs: top("crumbs", 150),
  "sugar-flowers": top("rose", 5),
  flowers: top("flower", 8),
  macarons: top("macaron", 5),
  curls: top("curl", 8),
  truffles: top("truffle", 6),
  halva: top("halva", 18),
  clementine: top("clementine", 4),
  candles: top("candle", 5),
};

const DARK = "#2A140C";

function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
}

function blend(a: string, b: string, t: number): string {
  const [x, y] = [parseInt(a.slice(1), 16), parseInt(b.slice(1), 16)];
  return `#${[16, 8, 0].map((s) => Math.round(((x >> s) & 255) * (1 - t) + ((y >> s) & 255) * t).toString(16).padStart(2, "0")).join("")}`;
}

/**
 * The finished look of a cake from the decorations its recipe names. A recipe says "raspberries";
 * a pastry chef would set them between piped cream, petals and a leaf or two in colours of the cake
 * itself, and so does this.
 */
function garnish(a: CakeAnatomy, flavours: string[]): SpecTopping[] {
  const names = new Set(a.toppings ?? []);
  const coat = a.coating?.color ?? a.layers[a.layers.length - 1]?.color ?? "#F6EEDF";
  // Cream is piped in the cake's own colour, lightened; on a dark cake it is the filling's.
  const soft = a.layers.filter((l) => ["mousse", "cream", "buttercream", "cremeux", "cheesecake"].includes(l.kind)).map((l) => l.color);
  const pale = [coat, ...soft].find((c) => luminance(c) > 0.62) ?? soft.sort((x, y) => luminance(y) - luminance(x))[0] ?? "#F6EEDF";
  const cream = blend(pale, "#FFFFFF", 0.15);
  const fruity = a.layers.find((l) => l.kind === "confit" && luminance(l.color) < 0.4);
  const out: SpecTopping[] = [];
  const add = (...t: SpecTopping[]) => out.push(...t);

  if (names.has("gold-leaf")) add(top("feather", 4), top("truffle", 4), top("curl", 4), top("crisp", 26), top("crisp", 9, { color: "#D9A441", size: 0.8 }), top("goldleaf", 9));
  if (names.has("raspberries")) add(top("kiss", 5, { color: cream }), top("raspberry", 13), top("leaf", 4), top("petal", 8), top("goldleaf", 3, { size: 0.8 }));
  if (names.has("pistachios")) {
    add(top("kiss", 6, { color: cream }), top("pistachio", 170), top("kernel", 14));
    if (fruity) add(top("cherry", 7), top("leaf", 3));
    else add(top("petal", 9, { color: "#EFA3B4" }));
  }
  if (names.has("strawberries")) add(top("strawberry", 4), top("strawberry-half", 6), top("kiss", 4, { color: cream }), top("leaf", 4));
  if (names.has("berries")) add(top("strawberry-half", 3), top("raspberry", 9), top("blackberry", 5), top("blueberry", 14), top("leaf", 5));
  if (names.has("hazelnuts")) add(top("kiss", 6, { color: cream }), top("hazelnut", 12), top("crisp", 16, { color: "#B4601A" }), top("goldleaf", 5, { size: 0.8 }));
  if (names.has("coconut")) {
    add(top("coconut", 320), top("kiss", 5, { color: "#FFFFFF" }));
    if (flavours.includes("lemon") || a.layers.some((l) => l.kind === "cremeux" && luminance(l.color) > 0.75)) add(top("lime", 3), top("leaf", 4));
  }
  if (names.has("sprinkles")) add(top("kiss", 12, { color: luminance(coat) > 0.75 ? blend(coat, "#EE7C9C", 0.5) : cream, where: "ring" }), top("sprinkles", 220), top("sprinkles", 230, { where: "foot" }));
  if (names.has("crumbs")) {
    const crumb = a.layers.find((l) => l.kind === "sponge")?.color;
    add(top("kiss", 12, { color: cream, where: "ring" }), top("crumbs", 110, { color: crumb, where: "all", size: 0.7 }), top("crumbs", 330, { color: crumb, where: "foot" }));
  }
  if (names.has("caramel-drip")) add(top("kiss", 6, { color: cream }), top("shard", 5), top("crisp", 22, { color: "#B4601A" }), top("goldleaf", 4, { size: 0.7 }));
  if (names.has("clementine")) add(top("clementine", 4), top("hazelnut", 7), top("leaf", 4), top("crisp", 12, { color: "#6B2F12" }), top("goldleaf", 4, { size: 0.8 }));
  if (names.has("sugar-flowers")) add(top("rose", 7, { size: 1.15 }), top("flower", 9), top("leaf", 11), top("petal", 5));
  if (names.has("flowers")) add(top("flower", 7), top("leaf", 3));
  for (const n of ["blackberries", "blueberries", "cherries", "figs", "lime", "chestnuts", "macarons", "curls", "truffles", "halva"]) if (names.has(n)) add(TOPPING_MODELS[n]!);

  if (out.length === 0 && a.shape !== "tart") {
    if (a.shape === "loaf") add(top("chestnut", 6, { size: 1.5 }), top("feather", 4, { size: 2.1 }), top("curl", 4, { size: 2 }), top("raspberry", 5, { size: 1.5 }), top("goldleaf", 8, { size: 1.5 }));
    else if (a.coating?.kind === "glaze" || a.coating?.kind === "ganache")
      add(...(a.shape === "square" ? [top("curl", 4), top("crisp", 14), top("goldleaf", 6)] : [top("shard", 4), top("curl", 5, { color: blend(coat, DARK, 0.35) }), top("truffle", 3), top("crisp", 24, { color: "#B4601A" }), top("goldleaf", 6)]));
    else if (a.coating?.kind === "buttercream") add(top("macaron", 3), top("rose", 2), top("flower", 4), top("raspberry", 6), top("leaf", 5), top("goldleaf", 4, { size: 0.8 }));
  }
  return out;
}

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
  const knafeh = p.slug.includes("knafeh") || p.slug.includes("kunafa");
  const lift = a.shape === "tart" ? 1 : a.shape === "loaf" ? 2.1 : a.shape === "square" ? 1.9 : 1.3;
  const layers: SpecLayer[] = a.layers.map((l) => ({ kind: knafeh && l.kind === "crust" ? "kataifi" : l.kind, color: l.color, h: (l.mm / 100) * lift }));
  // Knafeh is turned out of its pan: the golden pastry ends up on top.
  if (knafeh) layers.sort((x, y) => Number(x.kind === "kataifi") - Number(y.kind === "kataifi"));
  const burnt = a.coating?.kind === "naked" && a.layers.every((l) => l.kind === "cheesecake");
  const coat = burnt ? { kind: "burnt" as const, color: a.coating!.color, t: 0.024 } : a.coating && COATINGS.includes(a.coating.kind as CoatingKind) ? { kind: a.coating.kind as CoatingKind, color: a.coating.color, t: Math.max(0.012, Math.min(0.06, a.coating.mm / 100)) } : null;
  const outline: Outline = a.shape === "square" ? "square" : a.shape === "heart" ? "heart" : a.shape === "loaf" ? "loaf" : "round";
  const tall = layers.reduce((s, l) => s + l.h, 0) > 0.75;
  const radius = a.shape === "tart" ? 1.05 : a.shape === "dome" ? 0.78 : a.shape === "loaf" ? 0.5 : tall ? 0.82 : 0.9;
  const names = a.toppings ?? [];
  const toppings = knafeh ? [top("pistachio", 620, { where: "all", size: 0.62 })] : garnish(a, p.flavours);
  const drip = names.includes("caramel-drip") ? "#9C5216" : null;
  const dusting = names.includes("cocoa") ? "#3B2116" : null;
  const candles: CakeSpec["candles"] = names.includes("candles") ? { model: "classic", count: 5 } : null;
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
    board: true,
  };
}

function assortmentFor(slug: string, cat: string, a: CakeAnatomy | null): Assortment | null {
  // A cake with layers of its own is drawn as that cake, whatever words are in its address.
  const whole = a !== null && a.shape !== "piece";
  const named = (word: string) => !whole && slug.includes(word);
  if (cat === "cupcakes") return "cupcakes";
  if (cat === "macarons" || named("macaron")) return "macarons";
  if (cat === "doughnuts") return "doughnuts";
  if (cat === "brownies") return "brownies";
  if (cat === "cookies") return "cookies";
  if (named("baklava")) return "baklava";
  if (named("maamoul")) return "maamoul";
  if (named("truffle")) return "truffles";
  if (cat === "celebration-packages") return /engage|wedding|khutub/.test(slug) ? "engagement" : "table";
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
    board: true,
  };
}

export function specHeight(spec: CakeSpec): number {
  if (spec.form === "assortment") return 0.6;
  return spec.tiers.reduce((s, t) => s + t.layers.reduce((a, l) => a + l.h, 0) + (t.coating?.t ?? 0), 0);
}
