import "@/styles/flavours.css";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isLocale } from "@velours/shared";
import { PageHead } from "@/components/catalog/PageHead";
import { FlavourExplorer, type FlavourWithProducts } from "@/components/flavours/FlavourExplorer";
import { getMessages } from "@/lib/server-messages";
import { pageMeta } from "@/lib/seo";
import { apiGet, getTheme } from "@/lib/server-api";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const m = await getMessages(locale);
  return pageMeta(locale, "/flavours", m.flavours.title, m.flavours.intro);
}

export default async function FlavoursPage({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const m = await getMessages(locale);
  const [flavours, theme] = await Promise.all([apiGet<FlavourWithProducts[]>("/api/v1/flavours", { locale, revalidate: 60 }), getTheme(locale)]);
  return (
    <>
      <PageHead locale={locale} title={m.flavours.title} intro={m.flavours.intro} />
      <FlavourExplorer flavours={flavours} variant={theme.cards.grid} />
    </>
  );
}
