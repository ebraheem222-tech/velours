import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { isLocale, pickText } from "@velours/shared";
import { PageHead } from "@/components/catalog/PageHead";
import { faqJsonLd, PageBlocks } from "@/components/content/PageBlocks";
import { pageMeta } from "@/lib/seo";
import { getPage } from "@/lib/server-api";

/** Pages that are only words; weddings, events, gifts and contact have pages of their own. */
const SIMPLE = ["about", "faq", "delivery", "privacy", "terms", "accessibility"] as const;
type Props = { params: Promise<{ locale: string; page: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, page } = await params;
  if (!isLocale(locale) || !(SIMPLE as readonly string[]).includes(page)) return {};
  const doc = await getPage(page, locale);
  if (!doc) return {};
  return pageMeta(locale, `/${page}`, pickText(doc.seo.title, locale) || pickText(doc.title, locale), pickText(doc.seo.description, locale) || pickText(doc.intro, locale));
}

export default async function ContentPage({ params }: Props) {
  const { locale, page } = await params;
  if (!isLocale(locale) || !(SIMPLE as readonly string[]).includes(page)) notFound();
  const doc = await getPage(page, locale);
  if (!doc) notFound();
  const faq = faqJsonLd(doc.blocks, locale);
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <article>
      {faq ? <script nonce={nonce} type="application/ld+json" dangerouslySetInnerHTML={{ __html: faq }} /> : null}
      <PageHead locale={locale} title={pickText(doc.title, locale)} intro={pickText(doc.intro, locale)} />
      <div className="wrap content-body">
        <PageBlocks blocks={doc.blocks} locale={locale} />
      </div>
    </article>
  );
}
