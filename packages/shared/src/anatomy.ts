import { z } from "zod";
import { localizedText, type LocalizedText } from "./locales";

/**
 * Cake anatomy: the layers a product is made of, bottom to top. The storefront draws them as the
 * layer strip on product cards, labels them on the cut-open cake, and the 3D renderer builds the
 * cross-section from them. Colours are art direction only; the real cake is handmade.
 */
export const LAYER_KINDS = [
  "sponge",
  "biscuit",
  "crust",
  "cream",
  "mousse",
  "ganache",
  "cremeux",
  "praline",
  "confit",
  "fruit",
  "cheesecake",
  "feuilletine",
  "meringue",
  "glaze",
  "velvet",
  "buttercream",
  "fondant",
  "naked",
] as const;
export type LayerKind = (typeof LAYER_KINDS)[number];

/** Layers that coat the outside of a cake rather than sitting inside it. */
export const COATING_KINDS: readonly LayerKind[] = ["glaze", "velvet", "buttercream", "fondant", "naked"];

export interface CakeLayer {
  kind: LayerKind;
  color: string;
  /** Height in millimetres for inside layers; thickness for the coating. */
  mm: number;
  name?: LocalizedText;
}

export const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a colour like #A3243B");

export const cakeLayerSchema = z.object({
  kind: z.enum(LAYER_KINDS),
  color: hexColor,
  mm: z.number().min(1).max(120),
  name: localizedText(80).optional(),
});

export const anatomySchema = z.object({
  shape: z.enum(["round", "square", "heart", "dome", "loaf", "ring", "tart", "piece"]).default("round"),
  layers: z.array(cakeLayerSchema).max(14),
  coating: cakeLayerSchema.optional(),
  toppings: z.array(z.string().max(40)).max(12).default([]),
});
export type CakeAnatomy = z.infer<typeof anatomySchema>;

export const LAYER_NAMES: Record<LayerKind, LocalizedText> = {
  sponge: { en: "Sponge", ar: "إسفنج", he: "ספוג" },
  biscuit: { en: "Biscuit", ar: "بسكويت", he: "ביסקוויט" },
  crust: { en: "Crust", ar: "قاعدة مقرمشة", he: "בסיס פריך" },
  cream: { en: "Cream", ar: "كريمة", he: "קרם" },
  mousse: { en: "Mousse", ar: "موس", he: "מוס" },
  ganache: { en: "Ganache", ar: "غاناش", he: "גנאש" },
  cremeux: { en: "Crémeux", ar: "كريمو", he: "קרמו" },
  praline: { en: "Praliné crunch", ar: "برالين مقرمش", he: "פרלין פריך" },
  confit: { en: "Fruit confit", ar: "كونفي الفاكهة", he: "קונפי פירות" },
  fruit: { en: "Fresh fruit", ar: "فاكهة طازجة", he: "פירות טריים" },
  cheesecake: { en: "Cheesecake", ar: "تشيز كيك", he: "עוגת גבינה" },
  feuilletine: { en: "Feuilletine", ar: "فويتين", he: "פייטין" },
  meringue: { en: "Meringue", ar: "مرنغ", he: "מרנג" },
  glaze: { en: "Mirror glaze", ar: "تغطية لامعة", he: "ציפוי מראה" },
  velvet: { en: "Velvet finish", ar: "لمسة مخملية", he: "גימור קטיפה" },
  buttercream: { en: "Buttercream", ar: "كريمة الزبدة", he: "קרם חמאה" },
  fondant: { en: "Fondant", ar: "فوندان", he: "פונדנט" },
  naked: { en: "Naked finish", ar: "بدون تغطية", he: "גימור חשוף" },
};

/** Proportions for the layer strip on product cards (inside layers only, bottom to top). */
export function layerStrip(anatomy: Pick<CakeAnatomy, "layers"> | null | undefined) {
  const layers = anatomy?.layers ?? [];
  const total = layers.reduce((s, l) => s + l.mm, 0) || 1;
  return layers.map((l) => ({ kind: l.kind, color: l.color, share: l.mm / total }));
}
