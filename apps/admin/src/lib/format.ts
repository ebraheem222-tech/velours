import type { Locale } from "@velours/shared";

const TZ = "Asia/Jerusalem";
const tag = (l: Locale) => (l === "ar" ? "ar-u-nu-latn" : l === "he" ? "he" : "en-GB");

export function money(minor: number, locale: Locale, currency = "ILS"): string {
  return new Intl.NumberFormat(tag(locale), { style: "currency", currency, minimumFractionDigits: minor % 100 === 0 ? 0 : 2, maximumFractionDigits: 2 }).format(minor / 100);
}

export function num(n: number, locale: Locale, digits = 0): string {
  return new Intl.NumberFormat(tag(locale), { maximumFractionDigits: digits }).format(n);
}

export function dateTime(v: string | Date | null | undefined, locale: Locale): string {
  if (!v) return "—";
  return new Intl.DateTimeFormat(tag(locale), { timeZone: TZ, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(v));
}

export function date(v: string | Date | null | undefined, locale: Locale, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" }): string {
  if (!v) return "—";
  return new Intl.DateTimeFormat(tag(locale), { timeZone: TZ, ...opts }).format(new Date(v));
}

/** A day key (YYYY-MM-DD) shown as a date, without time-zone shifts. */
export function day(key: string | null | undefined, locale: Locale, opts: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" }): string {
  if (!key) return "—";
  return new Intl.DateTimeFormat(tag(locale), { timeZone: "UTC", ...opts }).format(new Date(`${key}T12:00:00Z`));
}

export function todayKey(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

/**
 * Whole or decimal shekels typed by staff → agorot. Arabic digits count too, and a comma is a decimal
 * point only when it cannot stand between thousands: "12,5" is twelve and a half, "1,200" is not 1.2.
 */
export function toMinor(v: string): number | null {
  const t = v
    .replace(/[٠-٩۰-۹]/g, (d) => String((d.codePointAt(0)! & 0xf) % 10))
    .replace(/٫/g, ".")
    .replace(/،/g, ",")
    .replace(/[^\d.,-]/g, "")
    .replace(/,(?=\d{3}(?:[.,]|$))/g, "")
    .replace(",", ".");
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}

export function fromMinor(minor: number | null | undefined): string {
  if (minor === null || minor === undefined) return "";
  return (minor / 100).toFixed(minor % 100 === 0 ? 0 : 2);
}

/** A stored moment as the bakery's calendar day (YYYY-MM-DD) for a date input. */
export function dayOf(v: string | Date | null | undefined): string {
  if (!v) return "";
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(v));
}

/** The first (or last) moment of a bakery calendar day, as an ISO time; summer time included. */
export function dayEdge(key: string, edge: "start" | "end"): string {
  const [y, m, d] = key.split("-").map(Number) as [number, number, number];
  const wall = edge === "start" ? Date.UTC(y, m - 1, d, 0, 0, 0) : Date.UTC(y, m - 1, d, 23, 59, 59);
  // Israel's offset on that day: read the wall clock there at the same instant.
  const offsetAt = (t: number) => {
    const p = Object.fromEntries(
      new Intl.DateTimeFormat("en-US", { timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
        .formatToParts(new Date(t))
        .map((x) => [x.type, x.value]),
    );
    return Date.UTC(+p.year!, +p.month! - 1, +p.day!, +p.hour!, +p.minute!, +p.second!) - t;
  };
  let t = wall - offsetAt(wall);
  t = wall - offsetAt(t);
  return new Date(t).toISOString();
}
