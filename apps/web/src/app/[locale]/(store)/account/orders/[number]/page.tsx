import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { isLocale, pickText } from "@velours/shared";
import { OrderView } from "@/components/order/OrderView";
import { fmt } from "@/lib/fmt";
import { getMessages } from "@/lib/server-messages";
import { apiFind, apiGet } from "@/lib/server-api";
import type { CheckoutOptions, Me, PublicOrder } from "@/lib/types";

type Props = { params: Promise<{ locale: string; number: string }> };

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function AccountOrderPage({ params }: Props) {
  const { locale, number } = await params;
  if (!isLocale(locale)) notFound();
  const me = await apiGet<Me>("/api/v1/auth/me", { locale, session: true });
  if (!me.customer) redirect(`/${locale}/account/login?next=${encodeURIComponent(`/${locale}/account/orders/${number}`)}`);
  const m = await getMessages(locale);
  const [order, options] = await Promise.all([
    apiFind<PublicOrder>(`/api/v1/account/orders/${encodeURIComponent(number)}`, { locale, session: true }),
    apiGet<CheckoutOptions>("/api/v1/checkout/options", { locale, revalidate: 60 }),
  ]);
  if (!order) notFound();
  return (
    <>
      <div className="wrap pt-8">
        <Link href={`/${locale}/account#orders`} className="link small">
          {m.common.back}
        </Link>
      </div>
      <OrderView order={order} locale={locale} m={m} pickupAddress={pickText(options.pickupAddress, locale)} intro={<h1 className="display t-1">{fmt(m.order.number, { number: order.number })}</h1>} />
    </>
  );
}
