import { z } from "zod";

export const LOCALES = ["ar", "he", "en"] as const;
export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = "ar";

const RTL = new Set<Locale>(["ar", "he"]);

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

export function direction(locale: Locale): "rtl" | "ltr" {
  return RTL.has(locale) ? "rtl" : "ltr";
}

/** BCP 47 tag used for Intl formatting. Arabic keeps Latin digits, as is usual in Israel. */
export function intlLocale(locale: Locale): string {
  switch (locale) {
    case "ar":
      return "ar-u-nu-latn";
    case "he":
      return "he-IL";
    default:
      return "en-GB";
  }
}

export const LOCALE_NAMES: Record<Locale, string> = {
  ar: "العربية",
  he: "עברית",
  en: "English",
};

/** A text stored in every language the store sells in. Missing languages fall back. */
export type LocalizedText = Partial<Record<Locale, string>>;

export const localizedText = (max = 2000) =>
  z
    .object({
      ar: z.string().trim().max(max).optional(),
      he: z.string().trim().max(max).optional(),
      en: z.string().trim().max(max).optional(),
    })
    .strict();

export const requiredLocalizedText = (max = 2000) =>
  localizedText(max).refine((v) => Object.values(v).some((s) => s && s.length > 0), {
    message: "Enter the text in at least one language",
  });

const FALLBACK: Locale[] = ["en", "ar", "he"];

/** Pick the text for a locale, falling back to the first language that has it. */
export function pickText(text: LocalizedText | null | undefined, locale: Locale): string {
  if (!text) return "";
  const own = text[locale];
  if (own) return own;
  for (const l of FALLBACK) {
    const v = text[l];
    if (v) return v;
  }
  return "";
}

/** True when the text exists in the requested locale itself (not through a fallback). */
export function hasOwnText(text: LocalizedText | null | undefined, locale: Locale): boolean {
  return Boolean(text && text[locale]);
}

/** One plain string with every language, used for search indexing. */
export function allTexts(...texts: (LocalizedText | null | undefined)[]): string {
  return texts
    .flatMap((t) => (t ? Object.values(t) : []))
    .filter(Boolean)
    .join(" \n ");
}
