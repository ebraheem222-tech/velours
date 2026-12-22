import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isLocale, pickText } from "@velours/shared";
import { Listing } from "@/components/catalog/Listing";
import { PageHead } from "@/components/catalog/PageHead";
import { PageBlocks } from "@/components/content/PageBlocks";
import { readListing } from "@/lib/listing";
import { getMessages } from "@/lib/server-messages";
import { pageMeta } from "@/lib/seo";
import { getBootstrap, getPage, getTheme } from "@/lib/server-api";

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const doc = await getPage("gifts", locale);
  return pageMeta(locale, "/gifts", pickText(doc?.seo.title, locale) || pickText(doc?.title, locale) || (await getMessages(locale)).nav.gifts, pickText(doc?.intro, locale));
}

export default async function GiftsPage({ params, searchParams }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const m = await getMessages(locale);
  const [doc, boot, theme, sp] = await Promise.all([getPage("gifts", locale), getBootstrap(locale), getTheme(locale), searchParams]);
  const cat = boot.categories.find((c) => c.slug === "gift-boxes");
  return (
    <>
      <PageHead locale={locale} title={pickText(doc?.title, locale) || m.nav.gifts} intro={pickText(doc?.intro, locale)} picture={cat?.image ?? null} />
      {doc?.blocks.length ? (
        <div className="wrap content-body">
          <PageBlocks blocks={doc.blocks} locale={locale} />
        </div>
      ) : null}
      <Listing locale={locale} m={m} theme={{ ...theme, cards: { ...theme.cards, grid: theme.cards.gifts } }} state={readListing(sp)} path="/gifts" base={{ category: "gift-boxes", gifts: "1" }} />
    </>
  );
}
