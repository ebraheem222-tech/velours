import type { LocalizedText } from "./locales";

/**
 * The eight curated themes. A theme is more than colours: it picks the typefaces for each script,
 * the hero composition, which product-card style each section uses, the layout of several
 * homepage sections, textures, ornaments, button shape, motion presets and the 3D lighting.
 * The merchant chooses one in the admin (draft, preview, publish) and may override fonts and colours.
 */
export const THEME_KEYS = ["noir", "parisian", "strawberry", "pistachio", "royal", "artisan", "rose", "roseNoir"] as const;
export type ThemeKey = (typeof THEME_KEYS)[number];

export const CARD_STYLES = [
  "editorial",
  "floating",
  "cinematic",
  "fullbleed",
  "minimal",
  "ingredient",
  "horizontal",
  "interactive",
  "gift",
  "magazine",
  "glaze",
] as const;
export type CardStyle = (typeof CARD_STYLES)[number];

/** Fonts the web app can load. The key is what themes and merchant overrides refer to. */
export const FONT_KEYS = [
  "bodoni",
  "bellefair",
  "youngSerif",
  "gilda",
  "marcellus",
  "familjen",
  "yeseva",
  "jost",
  "outfit",
  "figtree",
  "ebGaramond",
  "newsreader",
  "reemKufi",
  "elMessiri",
  "amiri",
  "marhey",
  "lateef",
  "arefRuqaa",
  "readex",
  "plexArabic",
  "frankRuhl",
  "suezOne",
  "plexHebrew",
] as const;
export type FontKey = (typeof FONT_KEYS)[number];

export const FONT_SCRIPTS: Record<FontKey, ("latin" | "arabic" | "hebrew")[]> = {
  bodoni: ["latin"],
  bellefair: ["latin", "hebrew"],
  youngSerif: ["latin"],
  gilda: ["latin"],
  marcellus: ["latin"],
  familjen: ["latin"],
  yeseva: ["latin"],
  jost: ["latin"],
  outfit: ["latin"],
  figtree: ["latin"],
  ebGaramond: ["latin"],
  newsreader: ["latin"],
  reemKufi: ["arabic", "latin"],
  elMessiri: ["arabic", "latin"],
  amiri: ["arabic", "latin"],
  marhey: ["arabic", "latin"],
  lateef: ["arabic", "latin"],
  arefRuqaa: ["arabic", "latin"],
  readex: ["arabic", "latin"],
  plexArabic: ["arabic", "latin"],
  frankRuhl: ["hebrew", "latin"],
  suezOne: ["hebrew", "latin"],
  plexHebrew: ["hebrew", "latin"],
};

export interface ThemeColors {
  ground: string;
  surface: string;
  surfaceAlt: string;
  ink: string;
  inkMuted: string;
  line: string;
  accent: string;
  accentInk: string;
  highlight: string;
}

export interface ThemeFonts {
  displayLatin: FontKey;
  bodyLatin: FontKey;
  displayArabic: FontKey;
  bodyArabic: FontKey;
  displayHebrew: FontKey;
  bodyHebrew: FontKey;
}

export type HeroComposition = "spotlight" | "vitrine" | "composition" | "garden" | "procession" | "workbench" | "theatre";
export type CollectionsLayout = "filmstrip" | "arches" | "blobs" | "plinths" | "tiers" | "grid" | "loges";
export type FlavourLayout = "orbit" | "index" | "swatches" | "garden" | "ribbons" | "table" | "drops";
export type Texture = "none" | "grain" | "paper" | "silk" | "linen" | "flour";
export type Ornament = "none" | "hairline" | "organic" | "botanical" | "filigree" | "stamp";
export type Reveal = "mask" | "fade" | "bloom" | "rise" | "curtain" | "cut";
export type Particles = "cocoa" | "sugar" | "seeds" | "pistachio" | "gold" | "flour" | "motes";

export interface ThemeDefinition {
  key: ThemeKey;
  name: LocalizedText;
  summary: LocalizedText;
  mode: "dark" | "light";
  /** The same design in the other light. Visitors can then switch between the two in the header. */
  counterpart?: ThemeKey;
  colors: ThemeColors;
  fonts: ThemeFonts;
  type: {
    /** Modular scale ratio for headings. */
    scale: number;
    displayWeight: number;
    /** Heading weight for Arabic, when the Arabic face needs a different one. */
    displayWeightArabic?: number;
    /** Letter spacing for Latin display text, in em. Arabic and Hebrew are never tracked. */
    displayTracking: number;
    displayLineHeight: number;
  };
  shape: { control: number; media: number; button: "solid" | "outline" | "pill" | "underline" };
  shadow: "none" | "soft" | "deep" | "glow";
  texture: Texture;
  ornament: Ornament;
  hero: HeroComposition;
  cards: { grid: CardStyle; featured: CardStyle; bestsellers: CardStyle; gifts: CardStyle; seasonal: CardStyle };
  layouts: { collections: CollectionsLayout; flavours: FlavourLayout };
  motion: { ease: string; duration: number; stagger: number; reveal: Reveal; parallax: number; particles: Particles };
  scene: {
    background: string;
    floor: string;
    key: string;
    keyIntensity: number;
    fill: string;
    rim: string;
    environment: number;
    exposure: number;
    particle: string;
  };
}

export const THEMES: Record<ThemeKey, ThemeDefinition> = {
  noir: {
    key: "noir",
    name: { en: "Chocolat Noir", ar: "شوكولا نوار", he: "שוקולה נואר" },
    summary: {
      en: "Espresso darkness, warm gold light and cinematic shadows. The cake sits under a single spotlight.",
      ar: "عتمة الإسبريسو وضوء ذهبي دافئ وظلال سينمائية. الكعكة تحت بقعة ضوء واحدة.",
      he: "חשכת אספרסו, אור זהוב חם וצללים קולנועיים. העוגה עומדת תחת זרקור יחיד.",
    },
    mode: "dark",
    colors: {
      ground: "#140C08",
      surface: "#1E130D",
      surfaceAlt: "#2A1B13",
      ink: "#F1E6D6",
      inkMuted: "#C2AD94",
      line: "#3E2C21",
      accent: "#CFA862",
      accentInk: "#140C08",
      highlight: "#B4483E",
    },
    fonts: {
      displayLatin: "bodoni",
      bodyLatin: "jost",
      displayArabic: "reemKufi",
      bodyArabic: "plexArabic",
      displayHebrew: "frankRuhl",
      bodyHebrew: "plexHebrew",
    },
    type: { scale: 1.414, displayWeight: 500, displayTracking: -0.015, displayLineHeight: 1.02 },
    shape: { control: 2, media: 0, button: "solid" },
    shadow: "glow",
    texture: "grain",
    ornament: "hairline",
    hero: "spotlight",
    cards: { grid: "cinematic", featured: "magazine", bestsellers: "floating", gifts: "gift", seasonal: "fullbleed" },
    layouts: { collections: "filmstrip", flavours: "orbit" },
    motion: { ease: "power3.out", duration: 1.1, stagger: 0.08, reveal: "mask", parallax: 0.22, particles: "cocoa" },
    scene: {
      background: "#140C08",
      floor: "#0D0705",
      key: "#FFD9A8",
      keyIntensity: 3.2,
      fill: "#5A3A26",
      rim: "#FFC98A",
      environment: 0.55,
      exposure: 1.0,
      particle: "#B98A5A",
    },
  },
  parisian: {
    key: "parisian",
    name: { en: "Parisian Patisserie", ar: "باتيسري باريسية", he: "פטיסרי פריזאי" },
    summary: {
      en: "Ivory, almond and champagne with dusty pink. A shop-window arch and fine editorial type.",
      ar: "عاجي ولوزي وشمبانيا مع وردي هادئ. واجهة محل مقوّسة وخطوط تحريرية رفيعة.",
      he: "שנהב, שקד ושמפניה עם ורוד מאובק. חלון ראווה מקושת וטיפוגרפיה עדינה.",
    },
    mode: "light",
    colors: {
      ground: "#F5EFE6",
      surface: "#FBF8F3",
      surfaceAlt: "#EADCCB",
      ink: "#3B2F2C",
      inkMuted: "#6B5B55",
      line: "#D8C6B4",
      accent: "#8A565B",
      accentInk: "#FFFFFF",
      highlight: "#D6A9A8",
    },
    fonts: {
      displayLatin: "bellefair",
      bodyLatin: "jost",
      displayArabic: "amiri",
      bodyArabic: "plexArabic",
      displayHebrew: "bellefair",
      bodyHebrew: "plexHebrew",
    },
    type: { scale: 1.333, displayWeight: 400, displayTracking: 0.005, displayLineHeight: 1.06 },
    shape: { control: 0, media: 999, button: "outline" },
    shadow: "none",
    texture: "paper",
    ornament: "hairline",
    hero: "vitrine",
    cards: { grid: "editorial", featured: "magazine", bestsellers: "minimal", gifts: "gift", seasonal: "horizontal" },
    layouts: { collections: "arches", flavours: "index" },
    motion: { ease: "power2.out", duration: 1.2, stagger: 0.1, reveal: "fade", parallax: 0.12, particles: "sugar" },
    scene: {
      background: "#F2E9DD",
      floor: "#E7D8C5",
      key: "#FFF3E2",
      keyIntensity: 2.4,
      fill: "#F3D9D4",
      rim: "#FFFFFF",
      environment: 1.0,
      exposure: 1.05,
      particle: "#FFFFFF",
    },
  },
  strawberry: {
    key: "strawberry",
    name: { en: "Strawberry Atelier", ar: "أتيليه الفراولة", he: "אטלייה תות" },
    summary: {
      en: "Strawberry red on pale pink and cream. Organic shapes, fruit cut-outs and a playful rhythm.",
      ar: "أحمر الفراولة على وردي فاتح وكريمي. أشكال عضوية وقصاصات فاكهة وإيقاع مرح.",
      he: "אדום תות על ורוד חיוור ושמנת. צורות אורגניות, פירות חתוכים וקצב שובב.",
    },
    mode: "light",
    colors: {
      ground: "#FBF0EE",
      surface: "#FFFAF8",
      surfaceAlt: "#F5D3D6",
      ink: "#4A0E1A",
      inkMuted: "#7A3A45",
      line: "#EBC1C6",
      accent: "#BF1E31",
      accentInk: "#FFFFFF",
      highlight: "#3F6B3A",
    },
    fonts: {
      displayLatin: "youngSerif",
      bodyLatin: "outfit",
      displayArabic: "marhey",
      bodyArabic: "readex",
      displayHebrew: "suezOne",
      bodyHebrew: "plexHebrew",
    },
    type: { scale: 1.5, displayWeight: 400, displayTracking: -0.02, displayLineHeight: 0.98 },
    shape: { control: 999, media: 48, button: "pill" },
    shadow: "soft",
    texture: "none",
    ornament: "organic",
    hero: "composition",
    cards: { grid: "interactive", featured: "floating", bestsellers: "ingredient", gifts: "gift", seasonal: "fullbleed" },
    layouts: { collections: "blobs", flavours: "swatches" },
    motion: { ease: "back.out(1.6)", duration: 0.9, stagger: 0.06, reveal: "bloom", parallax: 0.3, particles: "seeds" },
    scene: {
      background: "#F9E4E4",
      floor: "#F3CFD2",
      key: "#FFF1EC",
      keyIntensity: 2.6,
      fill: "#FFB3B8",
      rim: "#FFFFFF",
      environment: 1.1,
      exposure: 1.05,
      particle: "#C8202F",
    },
  },
  pistachio: {
    key: "pistachio",
    name: { en: "Pistachio Garden", ar: "حديقة الفستق", he: "גן הפיסטוק" },
    summary: {
      en: "Pistachio green, muted olive and warm cream. Botanical drawings, natural materials, slow motion.",
      ar: "أخضر الفستق وزيتوني هادئ وكريمي دافئ. رسوم نباتية ومواد طبيعية وحركة هادئة.",
      he: "ירוק פיסטוק, זית מעומעם ושמנת חמה. איורים בוטניים, חומרים טבעיים ותנועה איטית.",
    },
    mode: "light",
    colors: {
      ground: "#EFE7D4",
      surface: "#F8F3E8",
      surfaceAlt: "#DCE0C1",
      ink: "#27301F",
      inkMuted: "#545C42",
      line: "#CBC9A9",
      accent: "#56613A",
      accentInk: "#FFFFFF",
      highlight: "#93A66A",
    },
    fonts: {
      displayLatin: "gilda",
      bodyLatin: "figtree",
      displayArabic: "lateef",
      bodyArabic: "plexArabic",
      displayHebrew: "frankRuhl",
      bodyHebrew: "plexHebrew",
    },
    type: { scale: 1.333, displayWeight: 400, displayTracking: 0, displayLineHeight: 1.08 },
    shape: { control: 6, media: 6, button: "solid" },
    shadow: "soft",
    texture: "linen",
    ornament: "botanical",
    hero: "garden",
    cards: { grid: "ingredient", featured: "horizontal", bestsellers: "editorial", gifts: "gift", seasonal: "minimal" },
    layouts: { collections: "plinths", flavours: "garden" },
    motion: { ease: "sine.out", duration: 1.4, stagger: 0.12, reveal: "rise", parallax: 0.16, particles: "pistachio" },
    scene: {
      background: "#E9E3CC",
      floor: "#D9D6B5",
      key: "#FFF6DF",
      keyIntensity: 2.5,
      fill: "#C8D3A0",
      rim: "#FFFBEF",
      environment: 1.0,
      exposure: 1.0,
      particle: "#93A66A",
    },
  },
  royal: {
    key: "royal",
    name: { en: "Royal Celebration", ar: "احتفال ملكي", he: "חגיגה מלכותית" },
    summary: {
      en: "Cream, champagne gold and burgundy. Symmetry, tall tiered cakes and a ceremonial pace.",
      ar: "كريمي وذهبي شمبانيا وعنابي. تناظر وكعكات طبقات عالية وإيقاع احتفالي.",
      he: "שמנת, זהב שמפניה ובורדו. סימטריה, עוגות קומות גבוהות וקצב טקסי.",
    },
    mode: "light",
    colors: {
      ground: "#F4ECDF",
      surface: "#FBF7EF",
      surfaceAlt: "#E9D8C5",
      ink: "#3A0F1A",
      inkMuted: "#6A3F47",
      line: "#D9C2A2",
      accent: "#6B1E2E",
      accentInk: "#FBF7EF",
      highlight: "#B38F52",
    },
    fonts: {
      displayLatin: "marcellus",
      bodyLatin: "ebGaramond",
      displayArabic: "arefRuqaa",
      bodyArabic: "amiri",
      displayHebrew: "bellefair",
      bodyHebrew: "frankRuhl",
    },
    type: { scale: 1.414, displayWeight: 400, displayTracking: 0.03, displayLineHeight: 1.08 },
    shape: { control: 0, media: 0, button: "solid" },
    shadow: "deep",
    texture: "silk",
    ornament: "filigree",
    hero: "procession",
    cards: { grid: "minimal", featured: "magazine", bestsellers: "floating", gifts: "gift", seasonal: "horizontal" },
    layouts: { collections: "tiers", flavours: "ribbons" },
    motion: { ease: "power4.out", duration: 1.6, stagger: 0.14, reveal: "curtain", parallax: 0.1, particles: "gold" },
    scene: {
      background: "#EFE4D2",
      floor: "#E2D0B6",
      key: "#FFF4DE",
      keyIntensity: 2.8,
      fill: "#E8C9B8",
      rim: "#FFE7B8",
      environment: 1.0,
      exposure: 1.0,
      particle: "#D4B06A",
    },
  },
  artisan: {
    key: "artisan",
    name: { en: "Modern Artisan", ar: "حرفي معاصر", he: "אומן מודרני" },
    summary: {
      en: "Warm beige, terracotta and flour-dusted surfaces. A plain grid that lets the bakes speak.",
      ar: "بيج دافئ وطين محروق وأسطح عليها طحين. شبكة بسيطة تترك المخبوزات تتكلم.",
      he: "בז' חם, טרקוטה ומשטחים מאובקים בקמח. גריד פשוט שנותן למאפים לדבר.",
    },
    mode: "light",
    colors: {
      ground: "#E5DACA",
      surface: "#EEE6D9",
      surfaceAlt: "#D6C6AE",
      ink: "#2E2925",
      inkMuted: "#594F47",
      line: "#C4B39B",
      accent: "#963F25",
      accentInk: "#FFFFFF",
      highlight: "#6E7C5D",
    },
    fonts: {
      displayLatin: "familjen",
      bodyLatin: "newsreader",
      displayArabic: "readex",
      bodyArabic: "plexArabic",
      displayHebrew: "plexHebrew",
      bodyHebrew: "plexHebrew",
    },
    type: { scale: 1.25, displayWeight: 600, displayTracking: -0.03, displayLineHeight: 0.98 },
    shape: { control: 4, media: 2, button: "underline" },
    shadow: "none",
    texture: "flour",
    ornament: "stamp",
    hero: "workbench",
    cards: { grid: "fullbleed", featured: "horizontal", bestsellers: "minimal", gifts: "gift", seasonal: "editorial" },
    layouts: { collections: "grid", flavours: "table" },
    motion: { ease: "expo.out", duration: 0.8, stagger: 0.05, reveal: "cut", parallax: 0.08, particles: "flour" },
    scene: {
      background: "#E3D7C5",
      floor: "#CDB99C",
      key: "#FFF0DC",
      keyIntensity: 2.6,
      fill: "#D9A68C",
      rim: "#FFFFFF",
      environment: 0.9,
      exposure: 1.0,
      particle: "#FFFFFF",
    },
  },
  rose: {
    key: "rose",
    name: { en: "Rose Velours", ar: "روز ڤيلور", he: "רוז ולור" },
    summary: {
      en: "Sugar-icing pink and black cherry. Satin curtains open on the cake like a stage, and glaze pours in each flavour's colour.",
      ar: "وردي السكّر وكرز أسود. ستائر ساتان تنفتح على الكعكة كأنها على مسرح، وتغطية تنسكب بلون كل نكهة.",
      he: "ורוד סוכר ודובדבן שחור. וילונות סאטן נפתחים על העוגה כמו על במה, וציפוי נשפך בצבע של כל טעם.",
    },
    mode: "light",
    counterpart: "roseNoir",
    colors: {
      ground: "#FDE8ED",
      surface: "#FFF6F8",
      surfaceAlt: "#F9CBD7",
      ink: "#3F0A1F",
      inkMuted: "#7B3350",
      line: "#F1BACA",
      accent: "#AE1450",
      accentInk: "#FFF6F8",
      highlight: "#D94A78",
    },
    fonts: {
      displayLatin: "yeseva",
      bodyLatin: "figtree",
      displayArabic: "elMessiri",
      bodyArabic: "readex",
      displayHebrew: "frankRuhl",
      bodyHebrew: "plexHebrew",
    },
    type: { scale: 1.414, displayWeight: 400, displayWeightArabic: 600, displayTracking: -0.01, displayLineHeight: 1.04 },
    shape: { control: 999, media: 28, button: "pill" },
    shadow: "soft",
    texture: "none",
    ornament: "none",
    hero: "theatre",
    cards: { grid: "glaze", featured: "glaze", bestsellers: "glaze", gifts: "gift", seasonal: "cinematic" },
    layouts: { collections: "loges", flavours: "drops" },
    motion: { ease: "expo.out", duration: 1.1, stagger: 0.07, reveal: "curtain", parallax: 0.2, particles: "motes" },
    scene: {
      background: "#FAD6DF",
      floor: "#C9647F",
      key: "#FFF3EE",
      keyIntensity: 2.8,
      fill: "#FFC2D1",
      rim: "#FFFFFF",
      environment: 1.1,
      exposure: 1.05,
      particle: "#FFFFFF",
    },
  },
  roseNoir: {
    key: "roseNoir",
    name: { en: "Rose Noir", ar: "روز نوار", he: "רוז נואר" },
    summary: {
      en: "The same stage after dark: black cherry velvet, pink light, and the cake under the beam.",
      ar: "المسرح نفسه بعد الغروب: مخمل بلون الكرز الأسود وضوء وردي والكعكة تحت الشعاع.",
      he: "אותה במה אחרי רדת החשכה: קטיפת דובדבן שחור, אור ורוד והעוגה תחת האלומה.",
    },
    mode: "dark",
    counterpart: "rose",
    colors: {
      ground: "#1F0712",
      surface: "#2D0C1B",
      surfaceAlt: "#451529",
      ink: "#FFE6ED",
      inkMuted: "#E0A9BB",
      line: "#5A2239",
      accent: "#FF9DB8",
      accentInk: "#2B0614",
      highlight: "#FF6F98",
    },
    fonts: {
      displayLatin: "yeseva",
      bodyLatin: "figtree",
      displayArabic: "elMessiri",
      bodyArabic: "readex",
      displayHebrew: "frankRuhl",
      bodyHebrew: "plexHebrew",
    },
    type: { scale: 1.414, displayWeight: 400, displayWeightArabic: 600, displayTracking: -0.01, displayLineHeight: 1.04 },
    shape: { control: 999, media: 28, button: "pill" },
    shadow: "glow",
    texture: "grain",
    ornament: "none",
    hero: "theatre",
    cards: { grid: "glaze", featured: "glaze", bestsellers: "glaze", gifts: "gift", seasonal: "cinematic" },
    layouts: { collections: "loges", flavours: "drops" },
    motion: { ease: "expo.out", duration: 1.1, stagger: 0.07, reveal: "curtain", parallax: 0.2, particles: "motes" },
    scene: {
      background: "#1F0712",
      floor: "#14030B",
      key: "#FFDDE4",
      keyIntensity: 3.4,
      fill: "#9A2F57",
      rim: "#FF8FB0",
      environment: 0.75,
      exposure: 1.08,
      particle: "#FFB3C7",
    },
  },
};

export function isThemeKey(v: unknown): v is ThemeKey {
  return typeof v === "string" && (THEME_KEYS as readonly string[]).includes(v);
}

/** Merchant overrides on top of a theme. Only listed keys can be overridden. */
export interface ThemeOverrides {
  colors?: Partial<ThemeColors>;
  fonts?: Partial<ThemeFonts>;
}

export function resolveTheme(key: ThemeKey, overrides?: ThemeOverrides | null): ThemeDefinition {
  const base = THEMES[key];
  if (!overrides) return base;
  return {
    ...base,
    colors: { ...base.colors, ...(overrides.colors ?? {}) },
    fonts: { ...base.fonts, ...(overrides.fonts ?? {}) },
  };
}

/** WCAG contrast ratio between two #RRGGBB colours. Used to warn merchants about weak overrides. */
export function contrastRatio(a: string, b: string): number {
  const lum = (hex: string) => {
    const n = parseInt(hex.slice(1), 16);
    const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
      const s = c / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * ch[0]! + 0.7152 * ch[1]! + 0.0722 * ch[2]!;
  };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
}
