import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { isLocale, pickText } from "@velours/shared";
import { OrderView } from "@/components/order/OrderView";
import { fmt } from "@/lib/fmt";
import { getMessages } from "@/lib/server-messages";
import { apiFind, apiGet } from "@/lib/server-api";
import type { CheckoutOptions, PublicOrder } from "@/lib/types";

type Props = { params: Promise<{ locale: string; number: string }>; searchParams: Promise<{ t?: string; paid?: string; cancelled?: string }> };

export async function generateMetadata({ params }: { params: Promise<{ locale: string; number: string }> }): Promise<Metadata> {
  const { locale, number } = await params;
  const robots = { index: false, follow: false };
  if (!isLocale(locale)) return { robots };
  return { title: fmt((await getMessages(locale)).order.number, { number }), robots };
}

/** Where the payment page sends the customer back to, paid or not. */
export default async function OrderPage({ params, searchParams }: Props) {
  const { locale, number } = await params;
  if (!isLocale(locale)) notFound();
  const sp = await searchParams;
  const m = await getMessages(locale);
  const [order, options] = await Promise.all([
    apiFind<PublicOrder>(`/api/v1/orders/${encodeURIComponent(number)}`, { locale, session: true, query: { t: sp.t } }),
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
  const paid = order.paymentStatus === "PAID" || order.paymentStatus === "PARTIALLY_REFUNDED" || order.totalMinor === 0;
  const first = order.name.split(" ")[0] ?? order.name;
  const intro = paid ? (
    <>
      <h1 className="display t-1">{fmt(m.order.thanks, { name: first })}</h1>
      <p className="lede mt-4">
        {m.order.received} {m.order.paid}
      </p>
      <p className="small muted mt-3">{fmt(m.order.emailSent, { email: order.email })}</p>
    </>
  ) : (
    <>
      <h1 className="display t-1">{fmt(m.order.number, { number: order.number })}</h1>
      {sp.cancelled && order.canPay ? <p className="notice mt-4">{m.order.cancelled}</p> : null}
    </>
  );
  return <OrderView order={order} locale={locale} m={m} pickupAddress={pickText(options.pickupAddress, locale)} intro={intro} showTrackLink />;
}
