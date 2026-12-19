import { z } from "zod";
import { localizedText, type LocalizedText } from "./locales";
import { FONT_KEYS, THEME_KEYS } from "./themes";
import { hexColor } from "./anatomy";

/**
 * Content the merchant edits in the admin. Each document has a draft and a published copy; the
 * storefront shows the published copy, and staff can preview the draft before publishing.
 */
const lt = (max = 400) => localizedText(max).default({});
const id = z.string().max(64);

const base = { id: z.string().min(1).max(40), enabled: z.boolean().default(true) };

export const homeSectionSchema = z.discriminatedUnion("type", [
  z.object({
    ...base,
    type: z.literal("hero"),
    headline: lt(140),
    sub: lt(300),
    ctaShop: lt(40),
    ctaCustom: lt(40),
    featuredProductId: id.optional().nullable(),
    posterMediaId: id.optional().nullable(),
    videoMediaId: id.optional().nullable(),
  }),
  z.object({ ...base, type: z.literal("collections"), title: lt(120), intro: lt(300), collectionIds: z.array(id).max(8).default([]) }),
  z.object({ ...base, type: z.literal("bestsellers"), title: lt(120), limit: z.number().int().min(2).max(12).default(6) }),
  z.object({ ...base, type: z.literal("flavours"), title: lt(120), intro: lt(300) }),
  z.object({ ...base, type: z.literal("signature"), title: lt(120), body: lt(800), productId: id.optional().nullable() }),
  z.object({
    ...base,
    type: z.literal("story"),
    title: lt(120),
    intro: lt(300),
    stages: z.array(z.object({ title: lt(80), text: lt(300) })).length(5),
  }),
  z.object({ ...base, type: z.literal("seasonal"), title: lt(120), body: lt(500), collectionId: id.optional().nullable() }),
  z.object({ ...base, type: z.literal("builder"), title: lt(120), body: lt(500) }),
  z.object({ ...base, type: z.literal("weddings"), title: lt(120), body: lt(600), mediaId: id.optional().nullable() }),
  z.object({ ...base, type: z.literal("gifts"), title: lt(120), body: lt(400), collectionId: id.optional().nullable() }),
  z.object({ ...base, type: z.literal("atelier"), title: lt(120), body: lt(1200), mediaId: id.optional().nullable() }),
  z.object({ ...base, type: z.literal("reviews"), title: lt(120) }),
  z.object({
    ...base,
    type: z.literal("gallery"),
    title: lt(120),
    handle: z.string().max(60).default(""),
    mediaIds: z.array(id).max(12).default([]),
  }),
  z.object({ ...base, type: z.literal("newsletter"), title: lt(120), body: lt(300) }),
]);
export type HomeSection = z.infer<typeof homeSectionSchema>;
export type HomeSectionType = HomeSection["type"];

export const homeDocSchema = z.object({ sections: z.array(homeSectionSchema).max(20) });
export type HomeDoc = z.infer<typeof homeDocSchema>;

export const siteDocSchema = z.object({
  storeName: lt(80),
  tagline: lt(160),
  logoMediaId: id.optional().nullable(),
  contact: z
    .object({
      email: z.string().max(200).default(""),
      phone: z.string().max(40).default(""),
      whatsapp: z.string().max(40).default(""),
      address: lt(300),
      mapUrl: z.string().max(500).default(""),
    })
    .default({ email: "", phone: "", whatsapp: "", address: {}, mapUrl: "" }),
  social: z
    .object({
      instagram: z.string().max(200).default(""),
      facebook: z.string().max(200).default(""),
      tiktok: z.string().max(200).default(""),
    })
    .default({ instagram: "", facebook: "", tiktok: "" }),
  footerNote: lt(400),
  seo: z
    .object({
      titleSuffix: z.string().max(80).default(""),
      description: lt(300),
      ogImageMediaId: id.optional().nullable(),
    })
    .default({ titleSuffix: "", description: {} }),
});
export type SiteDoc = z.infer<typeof siteDocSchema>;

export const themeDocSchema = z.object({
  key: z.enum(THEME_KEYS),
  overrides: z
    .object({
      colors: z
        .object({
          ground: hexColor.optional(),
          surface: hexColor.optional(),
          surfaceAlt: hexColor.optional(),
          ink: hexColor.optional(),
          inkMuted: hexColor.optional(),
          line: hexColor.optional(),
          accent: hexColor.optional(),
          accentInk: hexColor.optional(),
          highlight: hexColor.optional(),
        })
        .partial()
        .optional(),
      fonts: z
        .object({
          displayLatin: z.enum(FONT_KEYS).optional(),
          bodyLatin: z.enum(FONT_KEYS).optional(),
          displayArabic: z.enum(FONT_KEYS).optional(),
          bodyArabic: z.enum(FONT_KEYS).optional(),
          displayHebrew: z.enum(FONT_KEYS).optional(),
          bodyHebrew: z.enum(FONT_KEYS).optional(),
        })
        .partial()
        .optional(),
    })
    .default({}),
});
export type ThemeDoc = z.infer<typeof themeDocSchema>;

export const bannersDocSchema = z.object({
  announcement: z
    .object({ enabled: z.boolean().default(false), text: lt(200), href: z.string().max(300).default("") })
    .default({ enabled: false, text: {}, href: "" }),
  promos: z
    .array(
      z.object({
        id: z.string().max(40),
        text: lt(200),
        href: z.string().max(300).default(""),
        mediaId: id.optional().nullable(),
        startsAt: z.string().max(40).optional().nullable(),
        endsAt: z.string().max(40).optional().nullable(),
      }),
    )
    .max(6)
    .default([]),
});
export type BannersDoc = z.infer<typeof bannersDocSchema>;

export const PAGE_SLUGS = [
  "about",
  "faq",
  "delivery",
  "privacy",
  "terms",
  "accessibility",
  "weddings",
  "events",
  "gifts",
  "contact",
] as const;
export type PageSlug = (typeof PAGE_SLUGS)[number];

export const pageBlockSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("text"), title: lt(160), body: lt(6000) }),
  z.object({ type: z.literal("image"), mediaId: id, caption: lt(200) }),
  z.object({ type: z.literal("faq"), items: z.array(z.object({ q: lt(300), a: lt(2000) })).max(40) }),
  z.object({ type: z.literal("steps"), title: lt(160), items: z.array(z.object({ title: lt(120), text: lt(600) })).max(10) }),
  z.object({ type: z.literal("notice"), body: lt(600) }),
]);
export type PageBlock = z.infer<typeof pageBlockSchema>;

export const pageDocSchema = z.object({
  title: lt(160),
  intro: lt(800),
  blocks: z.array(pageBlockSchema).max(40).default([]),
  seo: z.object({ title: lt(120), description: lt(300) }).default({ title: {}, description: {} }),
});
export type PageDoc = z.infer<typeof pageDocSchema>;

export const CONTENT_SCHEMAS = {
  site: siteDocSchema,
  theme: themeDocSchema,
  home: homeDocSchema,
  banners: bannersDocSchema,
} as const;

export function contentSchemaFor(key: string) {
  if (key in CONTENT_SCHEMAS) return CONTENT_SCHEMAS[key as keyof typeof CONTENT_SCHEMAS];
  if (key.startsWith("page:") && (PAGE_SLUGS as readonly string[]).includes(key.slice(5))) return pageDocSchema;
  return null;
}

export const HOME_SECTION_NAMES: Record<HomeSectionType, LocalizedText> = {
  hero: { en: "Hero", ar: "الواجهة الرئيسية", he: "פתיח" },
  collections: { en: "Featured collections", ar: "مجموعات مختارة", he: "קולקציות נבחרות" },
  bestsellers: { en: "Best sellers", ar: "الأكثر مبيعًا", he: "רבי מכר" },
  flavours: { en: "Flavour discovery", ar: "اكتشف النكهات", he: "גילוי טעמים" },
  signature: { en: "Signature cake", ar: "الكعكة المميزة", he: "עוגת הדגל" },
  story: { en: "How a cake is made (scroll story)", ar: "كيف تُصنع الكعكة", he: "איך נעשית עוגה" },
  seasonal: { en: "Seasonal collection", ar: "مجموعة الموسم", he: "קולקציה עונתית" },
  builder: { en: "Custom cake", ar: "كعكة حسب الطلب", he: "עוגה בהתאמה אישית" },
  weddings: { en: "Weddings and events", ar: "الأعراس والمناسبات", he: "חתונות ואירועים" },
  gifts: { en: "Gift boxes", ar: "علب الهدايا", he: "מארזי מתנה" },
  atelier: { en: "Our kitchen", ar: "مطبخنا", he: "המטבח שלנו" },
  reviews: { en: "Customer reviews", ar: "آراء الزبائن", he: "ביקורות לקוחות" },
  gallery: { en: "Gallery", ar: "معرض الصور", he: "גלריה" },
  newsletter: { en: "Newsletter", ar: "النشرة البريدية", he: "ניוזלטר" },
};
