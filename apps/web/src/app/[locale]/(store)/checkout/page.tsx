import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isLocale } from "@velours/shared";
import { PageHead } from "@/components/catalog/PageHead";
import { CheckoutView } from "@/components/checkout/CheckoutView";
import { getMessages } from "@/lib/server-messages";
import { pageMeta } from "@/lib/seo";
import { apiGet } from "@/lib/server-api";
import type { CheckoutOptions } from "@/lib/types";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return pageMeta(locale, "/checkout", (await getMessages(locale)).checkout.title, undefined, { index: false });
}

export default async function CheckoutPage({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const options = await apiGet<CheckoutOptions>("/api/v1/checkout/options", { locale, revalidate: 30 });
  return (
    <>
      <PageHead locale={locale} title={(await getMessages(locale)).checkout.title} />
      <CheckoutView options={options} />
    </>
  );
}
