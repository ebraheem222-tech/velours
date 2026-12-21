import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { isLocale, pickText } from "@velours/shared";
import { OrderView } from "@/components/order/OrderView";
import { fmt } from "@/lib/fmt";
import { getMessages } from "@/lib/server-messages";
import { apiFind, apiGet } from "@/lib/server-api";
import type { CheckoutOptions, PublicOrder } from "@/lib/types";

type Props = { params: Promise<{ locale: string; number: string }>; searchParams: Promise<{ t?: string }> };

export const metadata: Metadata = { robots: { index: false, follow: false } };

/** The link in every order email: the order's progress without signing in. */
export default async function TrackOrderPage({ params, searchParams }: Props) {
  const { locale, number } = await params;
  if (!isLocale(locale)) notFound();
  const { t } = await searchParams;
  const m = await getMessages(locale);
  const [order, options] = await Promise.all([
    apiFind<PublicOrder>(`/api/v1/orders/${encodeURIComponent(number)}`, { locale, session: true, query: { t } }),
    apiGet<CheckoutOptions>("/api/v1/checkout/options", { locale, revalidate: 60 }),
  ]);
  if (!order) {
    return (
      <div className="wrap empty-state">
        <h1 className="display t-2">{m.order.notFound}</h1>
        <Link href={`/${locale}/track`} className="btn btn-quiet mt-8">
          {m.order.trackTitle}
        </Link>
      </div>
    );
  }
  return (
    <OrderView
      order={order}
      locale={locale}
      m={m}
      pickupAddress={pickText(options.pickupAddress, locale)}
      intro={<h1 className="display t-1">{fmt(m.order.number, { number: order.number })}</h1>}
    />
  );
}
