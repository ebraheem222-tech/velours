import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isLocale, pickText } from "@velours/shared";
import { PageHead } from "@/components/catalog/PageHead";
import { InquiryForm } from "@/components/content/Forms";
import { PageBlocks } from "@/components/content/PageBlocks";
import { ProductCard } from "@/components/store/ProductCard";
import { getMessages } from "@/lib/server-messages";
import { pageMeta } from "@/lib/seo";
import { apiGet, getBootstrap, getPage, getTheme } from "@/lib/server-api";
import type { Paged, ProductCard as Card } from "@/lib/types";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const doc = await getPage("weddings", locale);
  return pageMeta(locale, "/weddings", pickText(doc?.seo.title, locale) || pickText(doc?.title, locale) || (await getMessages(locale)).nav.weddings, pickText(doc?.intro, locale));
}

export default async function WeddingsPage({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const m = await getMessages(locale);
  const [doc, boot, theme, cakes] = await Promise.all([
    getPage("weddings", locale),
    getBootstrap(locale),
    getTheme(locale),
    apiGet<Paged<Card>>("/api/v1/products", { locale, query: { category: "wedding-cakes", pageSize: 8 }, revalidate: 60 }),
  ]);
  const picture = boot.categories.find((c) => c.slug === "wedding-cakes")?.image ?? null;
  return (
    <>
      <PageHead locale={locale} title={pickText(doc?.title, locale) || m.nav.weddings} intro={pickText(doc?.intro, locale)} picture={picture} className="page-head-tall" />
      {doc?.blocks.length ? (
        <div className="wrap content-body">
          <PageBlocks blocks={doc.blocks} locale={locale} />
        </div>
      ) : null}
      {cakes.items.length ? (
        <section className="wrap section-tight" aria-labelledby="h-wcakes">
          <h2 id="h-wcakes" className="display t-2">
            {pickText(boot.categories.find((c) => c.slug === "wedding-cakes")?.name, locale)}
          </h2>
          <ul className="product-grid grid-4 mt-8">
            {cakes.items.map((p) => (
              <li key={p.id}>
                <ProductCard product={p} locale={locale} m={m} variant={theme.cards.featured} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <section id="inquiry" className="wrap section-tight inquiry" aria-labelledby="h-inquiry">
        <h2 id="h-inquiry" className="display t-2">
          {m.forms.inquiryTitle}
        </h2>
        <div className="mt-8 max-w-3xl">
          <InquiryForm kinds={["WEDDING"]} />
        </div>
      </section>
    </>
  );
}
