import type { LocalizedText } from "./locales";

/**
 * Flavour identities. Each flavour has its own palette, a texture used by the 3D renderer and the
 * 2D artwork, and a motion identity used by the flavour explorer. Allergens are NOT stored here:
 * they always come from the bakery's ingredient list for each product.
 */
export const FLAVOUR_KEYS = [
  "dark-chocolate",
  "milk-chocolate",
  "vanilla",
  "pistachio",
  "strawberry",
  "raspberry",
  "caramel",
  "coconut",
  "hazelnut",
  "coffee",
  "lemon",
  "red-velvet",
] as const;
export type FlavourKey = (typeof FLAVOUR_KEYS)[number];

export type FlavourTexture = "ganache" | "cream" | "crumb" | "seeded" | "syrup" | "flake" | "zest";
export type FlavourMotion = "pour" | "drift" | "float" | "burst" | "swirl" | "fall" | "glint";

export interface Flavour {
  key: FlavourKey;
  name: LocalizedText;
  note: LocalizedText;
  palette: { deep: string; base: string; light: string; accent: string };
  texture: FlavourTexture;
  motion: FlavourMotion;
  /** Ingredient artwork drawn by the web app (an id in its SVG set). */
  art: string;
}

export const FLAVOURS: Flavour[] = [
  {
    key: "dark-chocolate",
    name: { en: "Dark chocolate", ar: "شوكولاتة داكنة", he: "שוקולד מריר" },
    note: {
      en: "Seventy per cent cocoa, bitter and deep, with a long finish.",
      ar: "كاكاو بنسبة سبعين بالمئة، مرّ وعميق وطعمه يدوم.",
      he: "שבעים אחוז קקאו, מריר ועמוק, עם סיומת ארוכה.",
    },
    palette: { deep: "#1A0E09", base: "#3A2016", light: "#7A4D35", accent: "#C9A35E" },
    texture: "ganache",
    motion: "pour",
    art: "cocoa-pod",
  },
  {
    key: "milk-chocolate",
    name: { en: "Milk chocolate", ar: "شوكولاتة بالحليب", he: "שוקולד חלב" },
    note: {
      en: "Rounder and softer, with caramel notes.",
      ar: "أنعم وألطف، مع لمسة كراميل.",
      he: "עגול ורך יותר, עם נגיעות קרמל.",
    },
    palette: { deep: "#4A2C1C", base: "#8A5A3B", light: "#C9A07A", accent: "#E8CFA8" },
    texture: "ganache",
    motion: "swirl",
    art: "chocolate-bar",
  },
  {
    key: "vanilla",
    name: { en: "Vanilla", ar: "فانيلا", he: "וניל" },
    note: {
      en: "Whole vanilla pods, seeds scraped into the cream.",
      ar: "قرون فانيلا كاملة، بذورها في الكريمة.",
      he: "תרמילי וניל שלמים, הזרעים בתוך הקרם.",
    },
    palette: { deep: "#5C4A2A", base: "#E9D9B0", light: "#F7F0DD", accent: "#2E2416" },
    texture: "cream",
    motion: "drift",
    art: "vanilla-pod",
  },
  {
    key: "pistachio",
    name: { en: "Pistachio", ar: "فستق حلبي", he: "פיסטוק" },
    note: {
      en: "Roasted pistachio paste, green and nutty.",
      ar: "عجينة فستق محمص، خضراء وغنية.",
      he: "ממרח פיסטוק קלוי, ירוק ואגוזי.",
    },
    palette: { deep: "#3D4A22", base: "#93A66A", light: "#D6DEB4", accent: "#C45B78" },
    texture: "crumb",
    motion: "fall",
    art: "pistachio",
  },
  {
    key: "strawberry",
    name: { en: "Strawberry", ar: "فراولة", he: "תות שדה" },
    note: {
      en: "Fresh strawberries and a bright, barely set compote.",
      ar: "فراولة طازجة ومربى خفيف ومنعش.",
      he: "תותים טריים וקומפוט בהיר ורך.",
    },
    palette: { deep: "#6E0F1C", base: "#C8202F", light: "#F6C9CE", accent: "#3F6B3A" },
    texture: "seeded",
    motion: "burst",
    art: "strawberry",
  },
  {
    key: "raspberry",
    name: { en: "Raspberry", ar: "توت العليق", he: "פטל" },
    note: {
      en: "Sharp raspberry confit that cuts through chocolate.",
      ar: "مربى توت حامض يوازن الشوكولاتة.",
      he: "קונפי פטל חמצמץ שחותך את השוקולד.",
    },
    palette: { deep: "#5A0E22", base: "#A3243B", light: "#EDB8C4", accent: "#2B1712" },
    texture: "seeded",
    motion: "burst",
    art: "raspberry",
  },
  {
    key: "caramel",
    name: { en: "Caramel", ar: "كراميل", he: "קרמל" },
    note: {
      en: "Butter caramel cooked dark, with a pinch of sea salt.",
      ar: "كراميل بالزبدة مطهو حتى يغمق، مع رشة ملح بحري.",
      he: "קרמל חמאה מבושל כהה, עם קורט מלח ים.",
    },
    palette: { deep: "#5E3512", base: "#B47A41", light: "#EBCB98", accent: "#F7EBD6" },
    texture: "syrup",
    motion: "pour",
    art: "caramel-drop",
  },
  {
    key: "coconut",
    name: { en: "Coconut", ar: "جوز الهند", he: "קוקוס" },
    note: {
      en: "Toasted coconut flakes and a light coconut cream.",
      ar: "رقائق جوز هند محمصة وكريمة خفيفة.",
      he: "פתיתי קוקוס קלויים וקרם קוקוס קליל.",
    },
    palette: { deep: "#5B4A3A", base: "#EDE6DA", light: "#FBF8F2", accent: "#8C6E52" },
    texture: "flake",
    motion: "fall",
    art: "coconut",
  },
  {
    key: "hazelnut",
    name: { en: "Hazelnut", ar: "بندق", he: "אגוזי לוז" },
    note: {
      en: "Caramelised hazelnut praliné with a crunch.",
      ar: "برالين بندق مكرمل مع قرمشة.",
      he: "פרלין אגוזי לוז מקורמלים עם קראנץ'.",
    },
    palette: { deep: "#4A2A16", base: "#8E5C2E", light: "#D9B98E", accent: "#C9A35E" },
    texture: "crumb",
    motion: "fall",
    art: "hazelnut",
  },
  {
    key: "coffee",
    name: { en: "Coffee", ar: "قهوة", he: "קפה" },
    note: {
      en: "Espresso soak and a mascarpone coffee cream.",
      ar: "إسبريسو يُشرب في الإسفنج وكريمة ماسكاربوني بالقهوة.",
      he: "השריית אספרסו וקרם מסקרפונה קפה.",
    },
    palette: { deep: "#24160F", base: "#4B3022", light: "#B08D73", accent: "#E9DCC8" },
    texture: "syrup",
    motion: "swirl",
    art: "coffee-bean",
  },
  {
    key: "lemon",
    name: { en: "Lemon", ar: "ليمون", he: "לימון" },
    note: {
      en: "Lemon curd with zest, sharp and clean.",
      ar: "كريمة ليمون مع البشر، حادة ومنعشة.",
      he: "קרם לימון עם גרידה, חד ונקי.",
    },
    palette: { deep: "#5E5414", base: "#E3C93E", light: "#F8EDB3", accent: "#3F6B3A" },
    texture: "zest",
    motion: "glint",
    art: "lemon",
  },
  {
    key: "red-velvet",
    name: { en: "Red velvet", ar: "ريد فيلفيت", he: "רד ולווט" },
    note: {
      en: "Cocoa-tinted red sponge with vanilla cream cheese.",
      ar: "إسفنج أحمر بلمسة كاكاو مع كريمة الجبن بالفانيلا.",
      he: "ספוג אדום עם נגיעת קקאו וקרם גבינה וניל.",
    },
    palette: { deep: "#4A0B16", base: "#8E1D31", light: "#F3E3DC", accent: "#F7F1EA" },
    texture: "crumb",
    motion: "drift",
    art: "velvet",
  },
];

export const FLAVOUR_BY_KEY = Object.fromEntries(FLAVOURS.map((f) => [f.key, f])) as Record<
  FlavourKey,
  Flavour
>;

export function isFlavour(v: string): v is FlavourKey {
  return (FLAVOUR_KEYS as readonly string[]).includes(v);
}

/** Flavours that taste good together, used for "pairs well with" on the flavour explorer. */
export const FLAVOUR_PAIRS: Record<FlavourKey, FlavourKey[]> = {
  "dark-chocolate": ["raspberry", "hazelnut", "coffee"],
  "milk-chocolate": ["caramel", "hazelnut", "coconut"],
  vanilla: ["strawberry", "raspberry", "caramel"],
  pistachio: ["raspberry", "vanilla", "dark-chocolate"],
  strawberry: ["vanilla", "lemon", "pistachio"],
  raspberry: ["dark-chocolate", "pistachio", "vanilla"],
  caramel: ["hazelnut", "milk-chocolate", "coffee"],
  coconut: ["lemon", "milk-chocolate", "raspberry"],
  hazelnut: ["milk-chocolate", "coffee", "caramel"],
  coffee: ["dark-chocolate", "caramel", "hazelnut"],
  lemon: ["strawberry", "raspberry", "coconut"],
  "red-velvet": ["vanilla", "raspberry", "dark-chocolate"],
};

export const FLAVOUR_TEXTURE_NAMES: Record<FlavourTexture, LocalizedText> = {
  ganache: { en: "Silky and dense", ar: "حريري وكثيف", he: "משיי ודחוס" },
  cream: { en: "Light and creamy", ar: "خفيف وكريمي", he: "קליל וקרמי" },
  crumb: { en: "Tender crumb with crunch", ar: "طري مع قرمشة", he: "רך עם פריכות" },
  seeded: { en: "Juicy and bright", ar: "عصيري ومنعش", he: "עסיסי ורענן" },
  syrup: { en: "Glossy and slow", ar: "لامع وانسيابي", he: "מבריק וזורם" },
  flake: { en: "Soft flakes", ar: "رقائق ناعمة", he: "פתיתים רכים" },
  zest: { en: "Sharp and zesty", ar: "حاد ومنعش", he: "חד וחמצמץ" },
};
