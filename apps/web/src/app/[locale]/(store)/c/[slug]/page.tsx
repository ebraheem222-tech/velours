import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isLocale, pickText, type LocalizedText } from "@velours/shared";
import { Listing } from "@/components/catalog/Listing";
import { CategoryStrip, PageHead } from "@/components/catalog/PageHead";
import { readListing } from "@/lib/listing";
import { getMessages } from "@/lib/server-messages";
import { pageMeta } from "@/lib/seo";
import { apiFind, getBootstrap, getTheme } from "@/lib/server-api";
import type { Category } from "@/lib/types";

type Props = { params: Promise<{ locale: string; slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };
type CategoryPage = Category & { seo: { title?: LocalizedText; description?: LocalizedText } | null };

const find = (slug: string, locale: Parameters<typeof apiFind>[1]["locale"]) => apiFind<CategoryPage>(`/api/v1/categories/${encodeURIComponent(slug)}`, { locale, revalidate: 60 });

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!isLocale(locale)) return {};
  const c = await find(slug, locale);
  if (!c) return {};
  const sp = await searchParams;
  return pageMeta(
    locale,
    `/c/${c.slug}`,
    pickText(c.seo?.title, locale) || pickText(c.name, locale),
    pickText(c.seo?.description, locale) || pickText(c.description, locale),
    { index: Object.keys(sp).length === 0, image: c.image?.url },
  );
}

export default async function CategoryPage({ params, searchParams }: Props) {
  const { locale, slug } = await params;
  if (!isLocale(locale)) notFound();
  const [c, boot, theme, sp] = await Promise.all([find(slug, locale), getBootstrap(locale), getTheme(locale), searchParams]);
  if (!c) notFound();
  const m = await getMessages(locale);
  return (
    <>
      <PageHead
        locale={locale}
        title={pickText(c.name, locale)}
        intro={pickText(c.description, locale)}
        picture={c.image}
        crumbs={[{ href: `/${locale}/shop`, label: m.nav.allProducts }]}
      />
      <CategoryStrip
        locale={locale}
        current={c.slug}
        allHref={`/${locale}/shop`}
        allLabel={m.nav.allProducts}
        categories={boot.categories.map((x) => ({ slug: x.slug, label: pickText(x.name, locale), href: `/${locale}/c/${x.slug}`, image: x.image }))}
      />
      <Listing locale={locale} m={m} theme={theme} state={readListing(sp)} path={`/c/${c.slug}`} base={{ category: c.slug }} />
    </>
  );
}
