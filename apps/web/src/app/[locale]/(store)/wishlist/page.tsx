import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isLocale } from "@velours/shared";
import { WishlistView } from "@/components/account/WishlistView";
import { PageHead } from "@/components/catalog/PageHead";
import { getMessages } from "@/lib/server-messages";
import { pageMeta } from "@/lib/seo";
import { getTheme } from "@/lib/server-api";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return pageMeta(locale, "/wishlist", (await getMessages(locale)).common.wishlist, undefined, { index: false });
}

export default async function WishlistPage({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const theme = await getTheme(locale);
  return (
    <>
      <PageHead locale={locale} title={(await getMessages(locale)).common.wishlist} />
      <WishlistView variant={theme.cards.grid} />
    </>
  );
}
