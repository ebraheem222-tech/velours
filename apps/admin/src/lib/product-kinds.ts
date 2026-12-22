import { ALLERGENS, LOCALES, mergeAllergens, type CakeAnatomy, type FlavourKey, type LayerKind, type Locale, type LocalizedText } from "@velours/shared";
import { newOption, newVariant, type Form, type Group, type Picture, type Variant } from "./product-form";

/*
 * What the easy form knows about cakes, appetizers and gifts: how each is sold, what it is made of and
 * what customers usually choose. Everything here is a starting point the bakery can change; prices are
 * never suggested, only worked out from the first one the bakery writes.
 */

export type Kind = "cake" | "appetizer" | "gift";
export const KINDS: readonly Kind[] = ["cake", "appetizer", "gift"];
const TYPE: Record<Kind, string> = { cake: "STANDARD", appetizer: "APPETIZER", gift: "GIFT_BOX" };

/** The kind whose easy form can edit this product. The rarer types need every detail. */
export function easyKind(type: string): Kind | null {
  return KINDS.find((k) => TYPE[k] === type) ?? null;
}
export const isKind = (v: unknown): v is Kind => KINDS.includes(v as Kind);

export function startOf(kind: Kind): Partial<Form> {
  return { type: TYPE[kind], leadTimeHours: 24 };
}

const t = (en: string, ar: string, he: string): LocalizedText => ({ en, ar, he });

// ——— Ways to sell ———

/** One price, cakes by diameter, boxes or trays by pieces, by weight, or small/medium/large. */
export type Way = "one" | "sizes" | "boxes" | "trays" | "weight" | "sml";
export const WAYS: Record<Kind, readonly Way[]> = {
  cake: ["sizes", "one", "boxes", "weight"],
  appetizer: ["trays", "one", "boxes", "weight"],
  gift: ["one", "sml"],
};
/** The amounts offered as buttons: centimetres, pieces, grams, or 1 to 3 for small to large. */
export const READY: Record<Exclude<Way, "one">, readonly number[]> = {
  sizes: [14, 16, 18, 20, 22, 24, 26, 28, 30],
  boxes: [4, 6, 8, 12, 24],
  trays: [12, 24, 36, 48, 60],
  weight: [250, 500, 1000, 2000],
  sml: [1, 2, 3],
};
export const MOST: Record<Exclude<Way, "one">, number> = { sizes: 200, boxes: 500, trays: 1000, weight: 20_000, sml: 3 };

/** How many people a round cake of this diameter serves, as the store's own examples do. */
export const serves = (cm: number) => Math.max(1, Math.round((cm / 16) ** 2 * 8));

// Arabic counts 3 to 10 with the plural and 11 onwards with the singular.
const piecesAr = (n: number) => (n === 1 ? "قطعة واحدة" : n === 2 ? "قطعتان" : n % 100 >= 3 && n % 100 <= 10 ? `${n} قطع` : `${n} قطعة`);
/** After "box of" and "tray of", two takes its other ending. */
const ofPiecesAr = (n: number) => (n === 2 ? "قطعتين" : piecesAr(n));
const kilos = (g: number) => String(Math.round(g / 10) / 100);

export function amountName(way: Exclude<Way, "one">, n: number, servings?: number | null): LocalizedText {
  switch (way) {
    case "sizes":
      return servings ? t(`${n} cm, serves ${servings}`, `${n} سم، تكفي ${servings}`, `${n} ס״מ, ל־${servings}`) : t(`${n} cm`, `${n} سم`, `${n} ס״מ`);
    case "boxes":
      return t(n === 1 ? "Single piece" : `Box of ${n}`, n === 1 ? piecesAr(1) : `علبة ${ofPiecesAr(n)}`, n === 1 ? "יחידה אחת" : `מארז ${n} יחידות`);
    case "trays":
      return t(`Tray of ${n} pieces`, `صينية ${ofPiecesAr(n)}`, `מגש ${n} יחידות`);
    case "weight":
      return n >= 1000 ? t(`${kilos(n)} kg`, `${kilos(n)} كغ`, `${kilos(n)} ק״ג`) : t(`${n} g`, `${n} غ`, `${n} גרם`);
    case "sml":
      return [t("Small", "صغيرة", "קטן"), t("Medium", "وسط", "בינוני"), t("Large", "كبيرة", "גדול")][n - 1] ?? {};
  }
}

const same = (a: LocalizedText, b: LocalizedText) => (["ar", "he", "en"] as const).every((l) => (a[l] ?? "").trim() === (b[l] ?? "").trim());

/** The amount behind a size's name, when the name is one of ours. Null for a name written by hand. */
export function amountOf(way: Exclude<Way, "one">, v: Pick<Variant, "name" | "diameterCm" | "servings">): number | null {
  if (way === "sizes") return v.diameterCm;
  if (way === "sml") return READY.sml.find((n) => same(v.name, amountName("sml", n))) ?? null;
  const n = Number(/\d+(?:\.\d+)?/.exec(v.name.en ?? "")?.[0] ?? (way === "boxes" ? 1 : NaN));
  for (const amount of way === "weight" ? [n, n * 1000] : [n]) if (Number.isFinite(amount) && same(v.name, amountName(way, amount))) return amount;
  return null;
}

/** Whether a size's name was made here, so that it may follow the size when that changes. */
export const isAutoName = (way: Exclude<Way, "one">, v: Pick<Variant, "name" | "diameterCm" | "servings">) => {
  const n = amountOf(way, v);
  return n !== null && same(v.name, amountName(way, n, v.servings));
};

/** How a product that exists is sold. Sizes named by hand count as the kind's usual way. */
export function wayOf(kind: Kind, variants: Variant[]): Way {
  if (!variants.length) return "one";
  if (kind === "cake" && variants.some((v) => v.diameterCm)) return "sizes";
  const named = (["trays", "boxes", "weight", "sml"] as const).filter((w) => WAYS[kind].includes(w)).find((w) => variants.some((v) => amountOf(w, v) !== null));
  return named ?? WAYS[kind].find((w) => w !== "one")!;
}

/** Kitchen work of one: a big cake is baked the day before (see the production tasks). */
const units = (way: Way, n: number) => (way === "sizes" ? (n <= 18 ? 1 : n <= 22 ? 2 : 3) : way === "trays" ? Math.max(1, Math.round(n / 24)) : null);

export function makeVariant(way: Exclude<Way, "one">, n: number): Variant {
  const servings = way === "sizes" ? serves(n) : null;
  return newVariant({ name: amountName(way, n, servings), diameterCm: way === "sizes" ? n : null, servings, capacityUnits: units(way, n) });
}

/** Puts an amount in or takes it out, smallest first; sizes named by hand stay at the end. */
export function toggleAmount(way: Exclude<Way, "one">, list: Variant[], n: number): Variant[] {
  if (list.some((v) => amountOf(way, v) === n)) return list.filter((v) => amountOf(way, v) !== n);
  return [...list, makeVariant(way, n)].map((v, i) => ({ v, i, n: amountOf(way, v) ?? Infinity })).sort((a, b) => (a.n === b.n ? a.i - b.i : a.n - b.n)).map((x) => x.v);
}

/** An amount typed by hand. For weight, a small number means kilos: nobody sells 1.5 grams. */
export function typedAmount(way: Exclude<Way, "one">, typed: string): number | null {
  const n = Number(typed.replace(",", "."));
  if (!typed.trim() || !Number.isFinite(n) || n <= 0) return null;
  const grams = way === "weight" && n < 20 ? n * 1000 : n;
  // From a kilo on, the name shows tens of grams.
  const whole = way === "weight" && grams >= 1000 ? Math.round(grams / 10) * 10 : Math.round(grams);
  return whole >= 1 && whole <= MOST[way] ? whole : null;
}

/** A price as a bakery writes it: whole fives when it is large, half shekels when it is small. */
const roundPrice = (minor: number, how: (n: number) => number = Math.round) => {
  const step = minor >= 5000 ? 500 : minor >= 1000 ? 100 : 50;
  return Math.max(step, how(minor / step) * step);
};
/**
 * Prices for the sizes that have none, from the first that does: bigger costs more, a little less than in
 * proportion. Rounding never turns that around: a bigger box is not dearer by the piece than a smaller one.
 */
export function fillPrices(way: Exclude<Way, "one">, list: Variant[]): Variant[] {
  const from = list.find((v) => v.priceMinor > 0 && amountOf(way, v) !== null);
  if (!from) return list;
  const n0 = amountOf(way, from)!;
  const ratio = (n: number) => (way === "sml" ? [1, 1.5, 2.1][n - 1]! / [1, 1.5, 2.1][n0 - 1]! : (n / n0) ** (way === "sizes" ? 1.75 : 0.95));
  const prices = new Map<Variant, number>();
  // Outwards from the first price, each one held to the one before it.
  const fill = (side: { v: Variant; n: number }[], limit: (price: number, even: number) => number) => {
    let last = { n: n0, price: from.priceMinor };
    for (const { v, n } of side) {
      const price = v.priceMinor > 0 ? v.priceMinor : limit(roundPrice(from.priceMinor * ratio(n)), (last.price * n) / last.n);
      prices.set(v, price);
      last = { n, price };
    }
  };
  const byPiece = way !== "sizes" && way !== "sml";
  const known = list.flatMap((v) => (amountOf(way, v) === null ? [] : [{ v, n: amountOf(way, v)! }])).sort((a, b) => a.n - b.n);
  fill(known.filter((x) => x.n > n0), (price, even) => (byPiece ? Math.min(price, roundPrice(even, Math.floor)) : price));
  fill(known.filter((x) => x.n < n0).reverse(), (price, even) => (byPiece ? Math.max(price, roundPrice(even, Math.ceil)) : price));
  return list.map((v) => (v.priceMinor > 0 || !prices.has(v) ? v : { ...v, priceMinor: prices.get(v)! }));
}

// ——— What is inside a cake ———

export interface Part {
  key: string;
  name: LocalizedText;
  color: string;
  kind: LayerKind;
  mm: number;
  allergens: string[];
  /** A flavour this brings along. */
  flavour?: FlavourKey;
}
const part = (key: string, name: LocalizedText, kind: LayerKind, color: string, mm: number, allergens: string[] = [], flavour?: FlavourKey): Part => ({ key, name, kind, color, mm, allergens, flavour });

export const BASES: readonly Part[] = [
  part("vanilla", t("Vanilla", "فانيلا", "וניל"), "sponge", "#EED9A8", 16, ["gluten", "eggs", "milk"], "vanilla"),
  part("chocolate", t("Chocolate", "شوكولاتة", "שוקולד"), "sponge", "#3B2116", 16, ["gluten", "eggs", "milk", "soy"], "dark-chocolate"),
  part("red-velvet", t("Red velvet", "ريد ڤلڤت", "רד ולווט"), "sponge", "#8E1F2C", 16, ["gluten", "eggs", "milk"], "red-velvet"),
  part("pistachio", t("Pistachio", "فستق", "פיסטוק"), "sponge", "#A9B46A", 16, ["gluten", "eggs", "milk", "tree-nuts"], "pistachio"),
  part("almond", t("Almond", "لوز", "שקדים"), "sponge", "#E9D3A6", 14, ["gluten", "eggs", "tree-nuts"]),
  part("lemon", t("Lemon", "ليمون", "לימון"), "sponge", "#F0DFA0", 16, ["gluten", "eggs"], "lemon"),
  part("honey", t("Honey", "عسل", "דבש"), "sponge", "#C8955B", 12, ["gluten", "eggs", "milk"]),
  part("biscuit", t("Crushed biscuit base", "قاعدة بسكويت", "בסיס ביסקוויטים"), "crust", "#C99A5B", 8, ["gluten", "milk"]),
];
export const FILLINGS: readonly Part[] = [
  part("cream", t("Vanilla cream", "كريمة فانيلا", "קרם וניל"), "cream", "#F8F1E4", 8, ["milk"], "vanilla"),
  part("ganache", t("Chocolate ganache", "غاناش شوكولاتة", "גנאש שוקולד"), "ganache", "#24120C", 6, ["milk", "soy"], "dark-chocolate"),
  part("milk-mousse", t("Milk chocolate mousse", "موس شوكولاتة بالحليب", "מוס שוקולד חלב"), "mousse", "#7A4A2E", 18, ["milk", "soy"], "milk-chocolate"),
  part("strawberries", t("Fresh strawberries", "فراولة طازجة", "תותים טריים"), "fruit", "#D2343F", 14, [], "strawberry"),
  part("raspberry", t("Raspberry", "توت العليق", "פטל"), "confit", "#9E1B32", 6, [], "raspberry"),
  part("caramel", t("Salted caramel", "كراميل مملّح", "קרמל מלוח"), "cremeux", "#B86B2A", 6, ["milk"], "caramel"),
  part("pistachio", t("Pistachio cream", "كريمة الفستق", "קרם פיסטוק"), "cremeux", "#C3C98A", 10, ["milk", "eggs", "tree-nuts"], "pistachio"),
  part("hazelnut", t("Hazelnut crunch", "بندق مقرمش", "אגוזי לוז פריכים"), "praline", "#A8743E", 5, ["tree-nuts", "gluten", "milk", "soy"], "hazelnut"),
  part("lemon", t("Lemon curd", "كريمة الليمون", "קרם לימון"), "cremeux", "#F2D04B", 6, ["eggs", "milk"], "lemon"),
  part("coffee", t("Coffee cream", "كريمة القهوة", "קרם קפה"), "buttercream", "#6F4A33", 6, ["milk", "eggs"], "coffee"),
  part("coconut", t("Coconut cream", "كريمة جوز الهند", "קרם קוקוס"), "mousse", "#F5F1E8", 14, ["milk"], "coconut"),
  part("cheese", t("Cream cheese", "جبنة كريمية", "גבינת שמנת"), "cream", "#F3E3BE", 8, ["milk"]),
  part("cheesecake", t("Cheesecake", "تشيز كيك", "עוגת גבינה"), "cheesecake", "#F3E3BE", 36, ["milk", "eggs"]),
];
export const COATS: readonly Part[] = [
  part("buttercream", t("Smooth cream", "كريمة ناعمة", "קרם חלק"), "buttercream", "#F6EBD6", 4, ["milk", "eggs"]),
  part("glaze", t("Shiny glaze", "تغطية لامعة", "ציפוי מבריק"), "glaze", "#1A0C07", 2, ["milk"]),
  part("velvet", t("Velvet", "مخملي", "קטיפה"), "velvet", "#B3263A", 2, ["milk", "soy"]),
  part("fondant", t("Fondant", "فوندان", "פונדנט"), "fondant", "#F1C9CF", 3, []),
  part("naked", t("Without a coat", "بدون تغطية", "ללא ציפוי"), "naked", "#F7EFDF", 1, []),
];
export const COAT_COLOURS: readonly { color: string; name: LocalizedText }[] = [
  { color: "#F6EBD6", name: t("Ivory", "عاجي", "שנהב") },
  { color: "#FFFFFF", name: t("White", "أبيض", "לבן") },
  { color: "#F1C9CF", name: t("Pink", "وردي", "ורוד") },
  { color: "#B3263A", name: t("Red", "أحمر", "אדום") },
  { color: "#1A0C07", name: t("Dark chocolate", "شوكولاتة داكنة", "שוקולד מריר") },
  { color: "#7A4A2E", name: t("Milk chocolate", "شوكولاتة بالحليب", "שוקולד חלב") },
  { color: "#C3C98A", name: t("Pistachio", "فستقي", "פיסטוק") },
  { color: "#B86B2A", name: t("Caramel", "كراميل", "קרמל") },
  { color: "#F2D04B", name: t("Yellow", "أصفر", "צהוב") },
  { color: "#A9C7DE", name: t("Light blue", "أزرق فاتح", "תכלת") },
  { color: "#B8A9C9", name: t("Lavender", "لافندر", "לבנדר") },
];
/** By the names the store's drawings and 3D know (apps/web/src/three/spec.ts). */
export const TOPPINGS: readonly { key: string; name: LocalizedText; allergens: string[] }[] = [
  { key: "strawberries", name: t("Strawberries", "فراولة", "תותים"), allergens: [] },
  { key: "raspberries", name: t("Raspberries", "توت العليق", "פטל"), allergens: [] },
  { key: "berries", name: t("Mixed berries", "توت مشكّل", "פירות יער"), allergens: [] },
  { key: "cherries", name: t("Cherries", "كرز", "דובדבנים"), allergens: [] },
  { key: "pistachios", name: t("Pistachios", "فستق", "פיסטוקים"), allergens: ["tree-nuts"] },
  { key: "hazelnuts", name: t("Hazelnuts", "بندق", "אגוזי לוז"), allergens: ["tree-nuts"] },
  { key: "coconut", name: t("Coconut", "جوز الهند", "קוקוס"), allergens: [] },
  { key: "curls", name: t("Chocolate curls", "رقائق شوكولاتة", "שבבי שוקולד"), allergens: ["milk", "soy"] },
  { key: "macarons", name: t("Macarons", "ماكرون", "מקרונים"), allergens: ["tree-nuts", "eggs", "milk"] },
  { key: "sprinkles", name: t("Sprinkles", "حبيبات ملوّنة", "סוכריות צבעוניות"), allergens: [] },
  { key: "flowers", name: t("Edible flowers", "زهور صالحة للأكل", "פרחי מאכל"), allergens: [] },
  { key: "gold-leaf", name: t("Gold leaf", "ورق ذهب", "עלי זהב"), allergens: [] },
  { key: "candles", name: t("Candles", "شموع", "נרות"), allergens: [] },
];
export const SHAPES: readonly CakeAnatomy["shape"][] = ["round", "square", "heart", "dome", "loaf", "ring", "tart", "piece"];

export interface Recipe {
  shape: CakeAnatomy["shape"];
  base: string | null;
  fillings: string[];
  coat: string | null;
  coatColor: string;
  toppings: string[];
}
export const PLAIN: Recipe = { shape: "round", base: null, fillings: [], coat: null, coatColor: "#F6EBD6", toppings: [] };

/** The layers of a cake from what was tapped: a sponge between every two fillings, a biscuit base only below. */
export function anatomyOf(r: Recipe): CakeAnatomy | null {
  const base = BASES.find((b) => b.key === r.base);
  const fillings = r.fillings.flatMap((k) => FILLINGS.find((f) => f.key === k) ?? []);
  const coat = COATS.find((c) => c.key === r.coat);
  if (!base && !fillings.length) return null;
  const layer = (p: Part) => ({ kind: p.kind, color: p.color, mm: p.mm });
  const between = base?.kind === "sponge";
  const layers = [...(base ? [layer(base)] : []), ...fillings.flatMap((f) => [layer(f), ...(between ? [layer(base!)] : [])])];
  return { shape: r.shape, layers, ...(coat ? { coating: { kind: coat.kind, color: r.coatColor, mm: coat.mm } } : {}), toppings: r.toppings };
}

const layersKey = (a: CakeAnatomy | null) =>
  a ? JSON.stringify([a.layers.map((l) => [l.kind, l.color.toLowerCase(), l.mm, l.name ?? null]), a.coating ? [a.coating.kind, a.coating.color.toLowerCase(), a.coating.mm] : null]) : "";

/** The other way round: what was tapped for these layers, or null when they were written by hand and only the full form can show them. */
export function recipeOf(a: CakeAnatomy | null): Recipe | null {
  if (!a || (!a.layers.length && !a.coating)) return { ...PLAIN, shape: a?.shape ?? "round", toppings: a?.toppings ?? [] };
  const find = (list: readonly Part[], l: { kind: string; color: string; mm: number }) => list.find((p) => p.kind === l.kind && p.color.toLowerCase() === l.color.toLowerCase() && p.mm === l.mm);
  const base = a.layers[0] ? find(BASES, a.layers[0]) : undefined;
  const fillings = a.layers.flatMap((l) => (base && find([base], l) ? [] : (find(FILLINGS, l)?.key ?? [])));
  const coat = a.coating ? COATS.find((c) => c.kind === a.coating!.kind) : undefined;
  const r: Recipe = { shape: a.shape, base: base?.key ?? null, fillings, coat: coat?.key ?? null, coatColor: a.coating?.color ?? PLAIN.coatColor, toppings: a.toppings };
  return layersKey(anatomyOf(r)) === layersKey(a) ? r : null;
}

/** Allergens the chosen parts bring along. */
export function recipeAllergens(r: Recipe): string[] {
  return mergeAllergens(
    BASES.find((b) => b.key === r.base)?.allergens,
    ...r.fillings.map((k) => FILLINGS.find((f) => f.key === k)?.allergens),
    COATS.find((c) => c.key === r.coat)?.allergens,
    ...r.toppings.map((k) => TOPPINGS.find((x) => x.key === k)?.allergens),
  );
}
export function recipeFlavours(r: Recipe): FlavourKey[] {
  const all = [BASES.find((b) => b.key === r.base)?.flavour, ...r.fillings.map((k) => FILLINGS.find((f) => f.key === k)?.flavour)];
  return [...new Set(all.filter((x): x is FlavourKey => Boolean(x)))];
}

/** What was there and what comes along, in the usual order. Nothing is ever taken away by itself. */
export const addAllergens = (now: string[], more: readonly string[]): string[] => mergeAllergens(now, more);
/** The ones that turn up in a bakery every day; the rest wait behind "more". */
export const COMMON_ALLERGENS: readonly (typeof ALLERGENS)[number][] = ["gluten", "eggs", "milk", "tree-nuts", "peanuts", "soy", "sesame"];

// ——— How an appetizer is served ———

export const SERVED: readonly { key: string; text: LocalizedText }[] = [
  { key: "hot", text: t("Served hot", "تُقدَّم ساخنة", "מוגש חם") },
  { key: "cold", text: t("Served cold", "تُقدَّم باردة", "מוגש קר") },
  { key: "heat", text: t("Heat at home", "تُسخَّن في البيت", "לחימום בבית") },
  { key: "frozen", text: t("Frozen, ready to bake", "مجمّدة وجاهزة للخَبز", "קפוא, מוכן לאפייה") },
  { key: "spicy", text: t("Spicy", "حارّة", "חריף") },
];
const DOT = " · ";
export function servedText(keys: readonly string[]): LocalizedText | null {
  const on = SERVED.filter((s) => keys.includes(s.key));
  if (!on.length) return null;
  const join = (l: "ar" | "he" | "en") => on.map((s) => s.text[l]).join(DOT);
  return { ar: join("ar"), he: join("he"), en: join("en") };
}
/** The buttons behind this note, or null when somebody wrote it by hand. */
export function servedKeys(text: LocalizedText | null): string[] | null {
  if (!text || !Object.values(text).some((v) => v?.trim())) return [];
  const keys = SERVED.filter((s) => (text.ar ?? "").split(DOT).includes(s.text.ar!)).map((s) => s.key);
  return keys.length && same(servedText(keys)!, text) ? keys : null;
}

// ——— What customers often choose ———

const answers = (...list: (LocalizedText | { name: LocalizedText; color?: string; allergens?: string[] })[]) => list.map((x) => ("name" in x ? newOption({ name: x.name, color: x.color ?? null, allergens: x.allergens ?? [] }) : newOption({ name: x as LocalizedText })));
const group = (key: string, name: LocalizedText, required: boolean, kind: Group["kind"], options: Group["options"]): Group => ({ key, name, required, kind, options });

/** Ready questions for each kind. Their answers add nothing to the price until the bakery says so. */
export const READY_GROUPS: Record<Kind, readonly Group[]> = {
  cake: [
    group("filling", t("Filling", "الحشوة", "מילוי"), true, "SINGLE", answers(t("Chocolate", "شوكولاتة", "שוקולד"), t("Vanilla", "فانيلا", "וניל"), t("Strawberry", "فراولة", "תות"))),
    group("colour", t("Cream colour", "لون الكريمة", "צבע הקרם"), true, "SINGLE", answers({ name: t("White", "أبيض", "לבן"), color: "#FFFFFF" }, { name: t("Pink", "وردي", "ורוד"), color: "#F1C9CF" }, { name: t("Light blue", "أزرق فاتح", "תכלת"), color: "#A9C7DE" })),
    group("candles", t("Candles", "الشموع", "נרות"), false, "SINGLE", answers(t("Small candles", "شموع صغيرة", "נרות קטנים"), t("Number candle", "شمعة رقم", "נר מספר"))),
  ],
  appetizer: [
    group("sauce", t("Sauces", "الصلصات", "רטבים"), false, "MULTI", answers({ name: t("Tahini", "طحينة", "טחינה"), allergens: ["sesame"] }, { name: t("Yoghurt", "لبن", "יוגורט"), allergens: ["milk"] }, t("Hot sauce", "صلصة حارّة", "רוטב חריף"))),
    group("filling", t("Filling", "الحشوة", "מילוי"), true, "SINGLE", answers({ name: t("Cheese", "جبنة", "גבינה"), allergens: ["milk"] }, t("Meat", "لحمة", "בשר"), t("Spinach", "سبانخ", "תרד"))),
    group("ready", t("How would you like it?", "كيف تفضّلها؟", "איך תרצו?"), true, "SINGLE", answers(t("Ready to eat", "جاهزة للأكل", "מוכן לאכילה"), t("Frozen, to bake at home", "مجمّدة للخَبز في البيت", "קפוא לאפייה בבית"))),
  ],
  gift: [
    group("wrapping", t("Wrapping", "التغليف", "עטיפה"), true, "SINGLE", answers(t("Gift box", "علبة هدية", "קופסת מתנה"), t("Basket", "سلّة", "סלסלה"), t("Clear wrap and bow", "تغليف شفاف مع فيونكة", "עטיפה שקופה עם פפיון"))),
    group("ribbon", t("Ribbon colour", "لون الشريطة", "צבע הסרט"), true, "SINGLE", answers({ name: t("Gold", "ذهبي", "זהב"), color: "#C9A15B" }, { name: t("Red", "أحمر", "אדום"), color: "#B3263A" }, { name: t("Pink", "وردي", "ורוד"), color: "#F1C9CF" }, { name: t("White", "أبيض", "לבן"), color: "#FFFFFF" })),
  ],
};
/**
 * A ready text written over means something else now, so what was made for it goes: the other two
 * languages, and an answer's colour and allergens. Written back as it was, it is the ready one again.
 */
export function writeOver(kind: Kind, group: Group, at: number | null, next: LocalizedText, locale: Locale): { name: LocalizedText; color?: string | null; allergens?: string[] } {
  const ready = READY_GROUPS[kind].find((g) => group.key === g.key || group.key.startsWith(`${g.key}-`));
  const texts: { name: LocalizedText; color?: string | null; allergens?: string[] }[] = !ready ? [] : at === null ? [{ name: ready.name }] : ready.options.map(({ name, color, allergens }) => ({ name, color, allergens }));
  const was = at === null ? group.name : group.options[at]!.name;
  const written = (next[locale] ?? "").trim();
  if (written !== (was[locale] ?? "").trim()) {
    const alone = LOCALES.every((l) => l === locale || !was[l]?.trim());
    const back = alone && texts.find((x) => x.name[locale] === written);
    if (back) return { ...back };
    if (texts.some((x) => same(x.name, was))) return { name: { [locale]: next[locale] ?? "" }, ...(at === null ? {} : { color: null, allergens: [] }) };
  }
  return { name: next };
}
/** A key no other question of this product has: customers' answers are stored under it. */
export function freeKey(groups: readonly Group[], wanted: string): string {
  const used = new Set(groups.map((g) => g.key));
  if (!used.has(wanted)) return wanted;
  let n = 2;
  while (used.has(`${wanted}-${n}`)) n++;
  return `${wanted}-${n}`;
}

// ——— Everything else ———

/** Notice in hours, as the bakery says it: the same day, the day before, and so on. */
export const NOTICE = [3, 24, 48, 72, 168] as const;

/*
 * Photos: one stands for the product, and a cake may have one of its inside, shown when it is cut open.
 * What somebody chose stays; only a place that is empty is filled. A video never takes either.
 */
type IsVideo = (mediaId: string) => boolean;
const still = (m: Picture, video: IsVideo) => m.role !== "VIDEO" && !video(m.mediaId);

/** One more at the end: the main photo when there is none, then a cake's inside. */
export function addPicture(kind: Kind | null, list: readonly Picture[], mediaId: string, video: IsVideo): Picture[] {
  const has = (role: string) => list.some((m) => m.role === role);
  return [...list, { mediaId, role: video(mediaId) ? "VIDEO" : !has("HERO") ? "HERO" : kind === "cake" && !has("HOVER") ? "HOVER" : "GALLERY" }];
}
/** After one was taken away, the next photo steps into its place. */
export function fillPlaces(kind: Kind | null, list: readonly Picture[], video: IsVideo): Picture[] {
  const photos = list.filter((m) => still(m, video));
  // The inside becomes the main photo only when it is the last one left.
  const main = list.some((m) => m.role === "HERO") ? undefined : (photos.find((m) => m.role !== "HOVER") ?? photos[0]);
  const out = main ? asMain(list, main.mediaId) : [...list];
  if (kind !== "cake" || out.some((m) => m.role === "HOVER")) return out;
  const inside = out.find((m) => m.role !== "HERO" && still(m, video));
  return out.map((m) => (m === inside ? { ...m, role: "HOVER" } : m));
}
/** This one becomes the main photo, in front. If it was the inside, the two change places. */
export function asMain(list: readonly Picture[], mediaId: string): Picture[] {
  const one = list.find((m) => m.mediaId === mediaId);
  if (!one || one.role === "HERO") return [...list];
  return [{ ...one, role: "HERO" }, ...list.filter((m) => m !== one).map((m) => (m.role === "HERO" ? { ...m, role: one.role === "HOVER" ? "HOVER" : "GALLERY" } : m))];
}
/** This one shows the inside, right after the main photo. */
export function asInside(list: readonly Picture[], mediaId: string): Picture[] {
  const one = list.find((m) => m.mediaId === mediaId);
  if (!one || one.role === "HERO") return [...list];
  const rest = list.filter((m) => m !== one).map((m) => (m.role === "HOVER" ? { ...m, role: "GALLERY" } : m));
  const at = rest.findIndex((m) => m.role === "HERO") + 1;
  return [...rest.slice(0, at), { ...one, role: "HOVER" }, ...rest.slice(at)];
}

/** The category made when the first appetizer is saved. The store's menus give this address a place of its own. */
export const APPETIZERS = { slug: "appetizers", name: t("Appetizers", "مقبلات", "מתאבנים") };

export interface CategoryRow {
  id: string;
  slug: string;
  name: LocalizedText;
  products: number;
  kinds: string[];
  isActive: boolean;
}
/** The category a new product of this kind most likely belongs in: the only one there is, or the store's gift boxes. */
export function usualCategory(kind: Kind, all: readonly CategoryRow[]): CategoryRow | undefined {
  const own = all.filter((c) => (c.kinds ?? []).includes(kind) || (kind === "appetizer" && c.slug === APPETIZERS.slug));
  return own.length === 1 ? own[0] : kind === "gift" ? own.find((c) => c.slug === "gift-boxes") : undefined;
}
/** Categories to offer first for a kind: those that hold such products, and those that hold nothing yet. */
export function categoriesFor(kind: Kind, all: readonly CategoryRow[]): { first: CategoryRow[]; rest: CategoryRow[] } {
  const own = (c: CategoryRow) => (c.kinds ?? []).includes(kind) || (kind === "appetizer" && c.slug === APPETIZERS.slug);
  const first = [...all.filter(own), ...all.filter((c) => !own(c) && c.products === 0 && c.slug !== APPETIZERS.slug)];
  return { first, rest: all.filter((c) => !first.includes(c)) };
}
