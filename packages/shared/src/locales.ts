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

/**
 * How many hours or days, as each language counts them: Arabic has a word for one, a word for two, the
 * plural for 3 to 10 and the singular again from 11 ("3 ساعات", "24 ساعة"). `own` is the store's wording
 * with "{n}" in it: one the bakery wrote itself is used as it is.
 */
export function countText(n: number, unit: "hours" | "days", locale: Locale, own?: string): string {
  const [one, two, few, many] = {
    ar: { hours: ["ساعة واحدة", "ساعتين", "ساعات", "ساعة"], days: ["يوم واحد", "يومين", "أيام", "يومًا"] },
    he: { hours: ["שעה", "שעתיים", "שעות", "שעות"], days: ["יום", "יומיים", "ימים", "ימים"] },
    en: { hours: ["1 hour", "2 hours", "hours", "hours"], days: ["1 day", "2 days", "days", "days"] },
  }[locale][unit] as [string, string, string, string];
  const digits = new Intl.NumberFormat(intlLocale(locale)).format(n);
  if (own && own !== `{n} ${few}` && own !== `{n} ${many}`) return own.replace("{n}", digits);
  if (n === 1) return one;
  if (n === 2) return two;
  const tail = n % 100;
  return `${digits} ${tail >= 3 && tail <= 10 ? few : many}`;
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
