import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isLocale, pickText } from "@velours/shared";
import { PageHead } from "@/components/catalog/PageHead";
import { TrackForm } from "@/components/order/TrackForm";
import { getMessages } from "@/lib/server-messages";
import { pageMeta } from "@/lib/seo";
import { apiGet } from "@/lib/server-api";
import type { CheckoutOptions } from "@/lib/types";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return pageMeta(locale, "/track", (await getMessages(locale)).order.trackTitle);
}

export default async function TrackPage({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const m = await getMessages(locale);
  const options = await apiGet<CheckoutOptions>("/api/v1/checkout/options", { locale, revalidate: 60 });
  return (
    <>
      <PageHead locale={locale} title={m.order.trackTitle} intro={m.order.trackHint} />
      <TrackForm pickupAddress={pickText(options.pickupAddress, locale)} />
    </>
  );
}
