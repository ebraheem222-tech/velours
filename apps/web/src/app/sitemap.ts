import type { MetadataRoute } from "next";
import { LOCALES } from "@velours/shared";
import { apiGet } from "@/lib/server-api";

const SITE = process.env.PUBLIC_WEB_URL ?? "http://localhost:3050";
type Entry = { slug: string; updatedAt: string };

/** Every public page in all three languages, each listing its other-language versions. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const data = await apiGet<{ products: Entry[]; categories: Entry[]; collections: Entry[] }>("/api/v1/sitemap", { locale: "en", revalidate: 3600 }).catch(() => ({ products: [], categories: [], collections: [] }));
  const fixed = ["", "/shop", "/build", "/flavours", "/weddings", "/events", "/gifts", "/about", "/faq", "/delivery", "/contact", "/track", "/privacy", "/terms", "/accessibility"];
  const paths: { path: string; updated?: string }[] = [
    ...fixed.map((path) => ({ path })),
    ...data.categories.map((c) => ({ path: `/c/${c.slug}`, updated: c.updatedAt })),
    ...data.collections.map((c) => ({ path: `/collections/${c.slug}`, updated: c.updatedAt })),
    ...data.products.filter((p) => p.slug !== "design-your-cake").map((p) => ({ path: `/p/${p.slug}`, updated: p.updatedAt })),
  ];
  return paths.flatMap(({ path, updated }) =>
    LOCALES.map((l) => ({
      url: `${SITE}/${l}${path}`,
      lastModified: updated ? new Date(updated) : undefined,
      alternates: { languages: Object.fromEntries(LOCALES.map((x) => [x, `${SITE}/${x}${path}`])) },
    })),
  );
}
