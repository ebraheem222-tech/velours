import type { Metadata } from "next";
import { LOCALES, type Locale } from "@velours/shared";

/** Title, description, canonical address and the same page in the other languages. */
export function pageMeta(locale: Locale, path: string, title: string, description?: string, opts: { index?: boolean; image?: string } = {}): Metadata {
  const p = path === "/" ? "" : path;
  return {
    title,
    description: description || undefined,
    alternates: {
      canonical: `/${locale}${p}`,
      languages: Object.fromEntries(LOCALES.map((l) => [l, `/${l}${p}`])),
    },
    openGraph: { title, description: description || undefined, url: `/${locale}${p}`, images: opts.image ? [{ url: opts.image }] : undefined },
    robots: opts.index === false ? { index: false, follow: true } : undefined,
  };
}
