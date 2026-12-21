import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isLocale, pickText, type LocalizedText } from "@velours/shared";
import { Listing } from "@/components/catalog/Listing";
import { PageHead } from "@/components/catalog/PageHead";
import { readListing } from "@/lib/listing";
import { getMessages } from "@/lib/server-messages";
import { pageMeta } from "@/lib/seo";
import { apiFind, getTheme } from "@/lib/server-api";
import type { Collection } from "@/lib/types";

type Props = { params: Promise<{ locale: string; slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };
type CollectionPage = Collection & { seo: { title?: LocalizedText; description?: LocalizedText } | null };

const find = (slug: string, locale: Parameters<typeof apiFind>[1]["locale"]) => apiFind<CollectionPage>(`/api/v1/collections/${encodeURIComponent(slug)}`, { locale, revalidate: 60 });

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!isLocale(locale)) return {};
  const c = await find(slug, locale);
  if (!c) return {};
  return pageMeta(locale, `/collections/${c.slug}`, pickText(c.seo?.title, locale) || pickText(c.name, locale), pickText(c.seo?.description, locale) || pickText(c.description, locale), { image: c.image?.url });
}

export default async function CollectionPage({ params, searchParams }: Props) {
  const { locale, slug } = await params;
  if (!isLocale(locale)) notFound();
  const [c, theme, sp] = await Promise.all([find(slug, locale), getTheme(locale), searchParams]);
  if (!c) notFound();
  const m = await getMessages(locale);
  return (
    <>
      <PageHead locale={locale} title={pickText(c.name, locale)} intro={pickText(c.description, locale)} picture={c.image} crumbs={[{ href: `/${locale}/shop`, label: m.nav.allProducts }]} />
      <Listing locale={locale} m={m} theme={theme} state={readListing(sp)} path={`/collections/${c.slug}`} base={{ collection: c.slug }} />
    </>
  );
}
