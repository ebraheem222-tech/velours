import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isLocale, pickText } from "@velours/shared";
import { Listing } from "@/components/catalog/Listing";
import { CategoryStrip, PageHead } from "@/components/catalog/PageHead";
import { readListing } from "@/lib/listing";
import { getMessages } from "@/lib/server-messages";
import { pageMeta } from "@/lib/seo";
import { getBootstrap, getTheme } from "@/lib/server-api";

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const sp = await searchParams;
  // Filtered views are for shoppers, not for search engines.
  return pageMeta(locale, "/shop", (await getMessages(locale)).shop.title, undefined, { index: Object.keys(sp).length === 0 });
}

export default async function ShopPage({ params, searchParams }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const m = await getMessages(locale);
  const [boot, theme, sp] = await Promise.all([getBootstrap(locale), getTheme(locale), searchParams]);
  return (
    <>
      <PageHead locale={locale} title={m.shop.title} intro={pickText(boot.site.tagline, locale)} />
      <CategoryStrip
        locale={locale}
        allHref={`/${locale}/shop`}
        allLabel={m.nav.allProducts}
        categories={boot.categories.map((c) => ({ slug: c.slug, label: pickText(c.name, locale), href: `/${locale}/c/${c.slug}`, image: c.image }))}
      />
      <Listing locale={locale} m={m} theme={theme} state={readListing(sp)} path="/shop" base={{}} />
    </>
  );
}
