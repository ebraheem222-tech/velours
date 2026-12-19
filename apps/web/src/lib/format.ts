import { intlLocale, type Locale } from "@velours/shared";

/** "Thursday 24 December" in the store's language, for a YYYY-MM-DD day. */
export function formatDay(day: string, locale: Locale, opts: Intl.DateTimeFormatOptions = { weekday: "long", day: "numeric", month: "long" }): string {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  return new Intl.DateTimeFormat(intlLocale(locale), { ...opts, timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, d, 12)));
}

export function formatDate(iso: string, locale: Locale, timeZone = "Asia/Jerusalem"): string {
  return new Intl.DateTimeFormat(intlLocale(locale), { day: "numeric", month: "long", year: "numeric", timeZone }).format(new Date(iso));
}

export function formatNumber(n: number, locale: Locale): string {
  return new Intl.NumberFormat(intlLocale(locale)).format(n);
}

export function leadText(hours: number, m: { hours: string; days: string }, locale: Locale): string {
  if (hours >= 48 && hours % 24 === 0) return m.days.replace("{n}", formatNumber(hours / 24, locale));
  return m.hours.replace("{n}", formatNumber(hours, locale));
}
