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
  const doc = await getPage("events", locale);
  return pageMeta(locale, "/events", pickText(doc?.seo.title, locale) || pickText(doc?.title, locale) || (await getMessages(locale)).nav.events, pickText(doc?.intro, locale));
}

export default async function EventsPage({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const m = await getMessages(locale);
  const [doc, boot, theme, packages] = await Promise.all([
    getPage("events", locale),
    getBootstrap(locale),
    getTheme(locale),
    apiGet<Paged<Card>>("/api/v1/products", { locale, query: { category: "celebration-packages", pageSize: 8 }, revalidate: 60 }),
  ]);
  const cat = boot.categories.find((c) => c.slug === "celebration-packages");
  return (
    <>
      <PageHead locale={locale} title={pickText(doc?.title, locale) || m.nav.events} intro={pickText(doc?.intro, locale)} picture={cat?.image ?? null} />
      {doc?.blocks.length ? (
        <div className="wrap content-body">
          <PageBlocks blocks={doc.blocks} locale={locale} />
        </div>
      ) : null}
      {packages.items.length ? (
        <section className="wrap section-tight" aria-labelledby="h-packages">
          <h2 id="h-packages" className="display t-2">
            {pickText(cat?.name, locale)}
          </h2>
          <ul className="product-grid grid-4 mt-8">
            {packages.items.map((p) => (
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
          <InquiryForm kinds={["EVENT", "CORPORATE", "WEDDING"]} />
        </div>
      </section>
    </>
  );
}
