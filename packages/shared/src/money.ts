import { intlLocale, type Locale } from "./locales";

/** Currencies a merchant can sell in. Amounts are always stored in minor units (agorot, cents). */
export const CURRENCIES = ["ILS", "USD", "EUR", "GBP", "JOD"] as const;
export type Currency = (typeof CURRENCIES)[number];

const MINOR_DIGITS: Record<Currency, number> = { ILS: 2, USD: 2, EUR: 2, GBP: 2, JOD: 3 };

export function minorDigits(currency: Currency): number {
  return MINOR_DIGITS[currency];
}

export function toMinor(major: number, currency: Currency): number {
  return Math.round(major * 10 ** MINOR_DIGITS[currency]);
}

export function toMajor(minor: number, currency: Currency): number {
  return minor / 10 ** MINOR_DIGITS[currency];
}

const cache = new Map<string, Intl.NumberFormat>();

/** Format an amount for display. Whole amounts drop the decimals (₪240, not ₪240.00). */
export function formatMoney(minor: number, currency: Currency, locale: Locale): string {
  const digits = MINOR_DIGITS[currency];
  const whole = minor % 10 ** digits === 0;
  const key = `${locale}|${currency}|${whole}`;
  let f = cache.get(key);
  if (!f) {
    f = new Intl.NumberFormat(intlLocale(locale), {
      style: "currency",
      currency,
      minimumFractionDigits: whole ? 0 : digits,
      maximumFractionDigits: whole ? 0 : digits,
    });
    cache.set(key, f);
  }
  return f.format(toMajor(minor, currency));
}

/** Percentage of an amount in minor units, rounded half away from zero. */
export function percentOf(minor: number, percent: number): number {
  const v = (minor * percent) / 100;
  return Math.sign(v) * Math.round(Math.abs(v));
}

/** VAT contained in a price that already includes it. */
export function includedTax(grossMinor: number, ratePercent: number): number {
  if (ratePercent <= 0) return 0;
  return Math.round(grossMinor - grossMinor / (1 + ratePercent / 100));
}
